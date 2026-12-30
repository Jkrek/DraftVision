"""The draft board: who is in the class, and in what order.

Two things decide it, both on top of the model's own ranking:

1. DECLARATIONS (training_data/draft_status.json). The weekly build guesses a
   player's draft class from his year in school, which is wrong for an
   underclassman who declares and for a junior who goes back. On 2026-12-22
   that left two quarterbacks who had announced a return inside the 2027 top
   six and one who had declared filed under 2028. apply_draft_status() moves
   those players and re-ranks the classes it touched.

2. THE MARKET. Kalshi prices "will he go in the top N". Tested against the
   2026 draft (scripts/backtest_market_blend.py), those prices were better
   than the model two days out and no worse a month out, so the board uses
   them as an input instead of arguing with them. combined_board() blends the
   two and gives the market more say as the draft gets close.

The blend happens on log(rank). The model's top-N chance comes from a curve,
logit P(pick <= N) = a + b*log(rank) (models/topn_calibration.json), so a price
converts to the rank that would carry the same chance, and averaging log-ranks
is the same as averaging the two opinions in log-odds.

Pure functions, no Flask import. Prices only say where a player will be
picked: success_probability is never touched here.
"""
import bisect
import json
import math
import os
import re
from datetime import date, datetime, timezone

POSITIONS_PATH = "training_data/positions.json"
VAGUE_POSITIONS = {"OL", "DL", "DB"}
STATUS_PATH = "training_data/draft_status.json"
DECLARED, RETURNING, UNDECIDED = "declared", "returning", "undecided"
STATUSES = (DECLARED, RETURNING, UNDECIDED)

# Last pick of a typical seven-round draft. A range that runs past it means
# "could go undrafted", never "pick 4,041".
LAST_PICK = 257

# ── Class ranks and labels (shared with scripts/postprocess_board.py) ─────────
# A class needs this many graded rows before its rank order is a pick number.
MIN_CLASS_ROWS = 100


def class_pick_arrays(rows):
    """draft_class -> sorted raw model_pick floats (the per-class rank index)."""
    by_class = {}
    for p in rows:
        if p.get("model_pick") is not None:
            by_class.setdefault(int(p.get("draft_class") or 0), []).append(float(p["model_pick"]))
    for v in by_class.values():
        v.sort()
    return by_class


def nominal_rank(arr, raw):
    """Raw model pick -> 1-based rank within its class, or None when the
    class is too thin to rank (mirrors XGBOost.nominal_draft_pick)."""
    if raw is None or not arr or len(arr) < MIN_CLASS_ROWS:
        return None
    return 1 + bisect.bisect_left(arr, float(raw))


def pick_bounds(raw, nominal):
    """(low, high) for "likely pick range", in real draft picks, or None.

    The range was measured in picks, so it is shown in picks. It used to be
    turned into a rank on the board, which squeezed the late end to nothing.
    300 or so means he may not be drafted."""
    if not isinstance(raw, dict) or raw.get("lo") is None or raw.get("hi") is None:
        return None
    lo, hi = sorted((float(raw["lo"]), float(raw["hi"])))
    lo, hi = max(1, int(lo)), int(-(-hi // 1))
    if nominal is not None:
        lo, hi = min(lo, int(nominal)), max(hi, int(nominal))
    return lo, max(lo, hi)


def apply_nominal_picks(rows, classes=None):
    """Write projected_pick and pick_lo / pick_hi onto every row.

    projected_pick is his rank by raw model_pick within his draft class. The
    range is pick_range_raw, or the served pick_range on a row from before that
    field, and is left unset when neither exists — slim_board then omits it.
    `classes` limits the work to those draft classes. Returns the class index
    for callers that want to inspect it."""
    by_class = class_pick_arrays(rows)
    for p in rows:
        cls = int(p.get("draft_class") or 0)
        if classes is not None and cls not in classes:
            continue
        p["projected_pick"] = nominal_rank(by_class.get(cls) or [], p.get("model_pick"))
        served = p.get("pick_range") if isinstance(p.get("pick_range"), dict) else {}
        bounds = pick_bounds(p.get("pick_range_raw"), p["projected_pick"])
        if bounds is None and served.get("lo") is not None and served.get("hi") is not None:
            bounds = served["lo"], served["hi"]
        if bounds is None:
            p.pop("pick_lo", None)
            p.pop("pick_hi", None)
            continue
        p["pick_lo"], p["pick_hi"] = bounds
        if served:
            p["pick_range"] = dict(served, lo=bounds[0], hi=bounds[1])
    return by_class


def ladder(nominal, sp, gen_cut):
    if nominal is None:
        return None
    pk = float(nominal)
    if pk <= 2 and sp >= gen_cut: return "Generational"
    if pk <= 5:   return "Top 5 Pick"
    if pk <= 10:  return "Top 10 Pick"
    if pk <= 20:  return "Top 20 Pick"
    if pk <= 32:  return "1st Round"
    if pk <= 64:  return "2nd Round"
    if pk <= 105: return "3rd Round"
    if pk <= 145: return "4th Round"
    if pk <= 185: return "5th Round"
    if pk <= 262: return "Round 6–7"
    if pk <= 350: return "Priority UDFA"
    return "Undrafted"


GRADE_PCTS = [("A+", 98), ("A", 95), ("A-", 90), ("B+", 80), ("B", 70),
              ("B-", 55), ("C+", 45), ("C", 35), ("C-", 10)]

def grade_cutoffs(rows) -> list:
    """[(grade, lowest chance)] so that A+ is the top 2% of `rows`, A the top
    5%, and so on down to C-, everyone but the bottom 10%."""
    sps = sorted((float(p.get("success_probability") or 0) for p in rows), reverse=True)
    n = len(sps)
    return [(g, sps[min(n - 1, int(n * (100 - pct) / 100))]) for g, pct in GRADE_PCTS] if n else []


def generational_cut(rows):
    """Third-highest success probability on the whole board."""
    sps = sorted((float(p.get("success_probability") or 0) for p in rows), reverse=True)
    return sps[2] if len(sps) >= 3 else 1e9


# ── Declarations ──────────────────────────────────────────────────────────────
def load_status(path=STATUS_PATH):
    """The status file, or an empty one. Rows that are malformed are dropped
    with a message instead of taking the board down with them."""
    empty = {"draft_year": None, "draft_date": None, "players": []}
    if not os.path.exists(path):
        return empty
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        players = []
        for e in data.get("players", []):
            if e.get("status") in STATUSES and e.get("name") and e.get("team"):
                players.append(e)
            else:
                print(f"Draft status: skipped malformed entry {e!r}")
        return {"draft_year": int(data["draft_year"]), "draft_date": data.get("draft_date"),
                "players": players}
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        print(f"Draft status unavailable ({exc}) — classes stay as the weekly build guessed them")
        return empty


def norm_name(name):
    """Lowercase, no punctuation, no Jr. / III: sources disagree on all three."""
    name = re.sub(r"[.'\u2019,-]", "", (name or "").lower())
    return re.sub(r"\s+(jr|sr|ii|iii|iv|v)$", "", " ".join(name.split()))


def _key(name, team):
    return (norm_name(name), (team or "").strip().lower())


def status_index(status):
    """(name, team) and espn_id -> entry. The id wins: names collide."""
    idx = {}
    for e in status.get("players", []):
        idx[_key(e["name"], e["team"])] = e
        if e.get("espn_id"):
            idx[str(e["espn_id"])] = e
    return idx


def find_status(idx, row):
    e = idx.get(str(row["espn_id"])) if row.get("espn_id") else None
    if e:
        return e
    e = idx.get(_key(row.get("name"), row.get("team")))
    # same name and school but a different id is a different player
    if e and e.get("espn_id") and row.get("espn_id") and str(e["espn_id"]) != str(row["espn_id"]):
        return None
    return e


def load_positions(path=POSITIONS_PATH):
    """{espn_id: exact position} for players ESPN only calls OL, DL or DB."""
    try:
        with open(path, encoding="utf-8") as fh:
            return {k: v["position"] for k, v in json.load(fh)["positions"].items()}
    except (OSError, ValueError, KeyError):
        return {}


def exact_position(row, positions):
    """The row's position, made exact when ESPN's label is one of the vague ones."""
    pos = row.get("position")
    return positions.get(str(row.get("espn_id")), pos) if pos in VAGUE_POSITIONS else pos


def apply_draft_status(rows, status):
    """Rows with declared players moved into the draft year, returning players
    moved to the next one, and the affected classes re-ranked and relabelled.

    Idempotent, and never edits the caller's rows. A row the status file does
    not mention keeps the class the weekly build gave it."""
    year = status.get("draft_year")
    if not year or not status.get("players"):
        return rows
    idx, out, touched = status_index(status), [], set()
    for p in rows:
        e = find_status(idx, p)
        if e is None:
            out.append(p)
            continue
        q = dict(p, draft_status=e["status"])
        old = int(p.get("draft_class") or 0)
        new = old
        if e["status"] == DECLARED:
            new = year
        elif e["status"] == RETURNING and old <= year:
            new = year + 1
        if new != old:
            q["draft_class"] = new
            touched |= {old, new}
        out.append(q)
    if touched:
        out = [dict(p) if int(p.get("draft_class") or 0) in touched else p for p in out]
        apply_nominal_picks(out, classes=touched)
        cut = generational_cut(out)
        for p in out:
            if int(p.get("draft_class") or 0) in touched:
                label = ladder(p.get("projected_pick"), float(p.get("success_probability") or 0), cut)
                if label:
                    p["draft_grade"] = label
    return out


# ── The market as an input ────────────────────────────────────────────────────
# A quote counts when both sides are close enough to mean something, or when
# nobody will pay more than a few cents (a clear "no").
MAX_SPREAD_CENTS = 15
MIN_BID_CENTS = 2
CHEAP_ASK_CENTS = 10

# Chances are held inside this band before blending. The curves were fit on
# six drafts and cannot tell 1% from 0.01%; without the floor a player the
# model has no data on could never be moved by a price.
P_FLOOR, P_CEIL = 0.01, 0.99

# The market's share of the blend: half until a month out, then rising in a
# straight line to 90% two days before the draft. From one draft (2026), so
# re-run scripts/backtest_market_blend.py after the 2027 one.
WEIGHT_EARLY, WEIGHT_LATE = 0.5, 0.9
RAMP_START_DAYS, RAMP_END_DAYS = 30, 2


def days_to_draft(status, today=None):
    try:
        d = date.fromisoformat(status.get("draft_date") or "")
    except ValueError:
        return None
    today = today or datetime.now(timezone.utc).date()
    return (d - today).days


def market_weight(days):
    if days is None or days >= RAMP_START_DAYS:
        return WEIGHT_EARLY
    share = (RAMP_START_DAYS - max(days, RAMP_END_DAYS)) / (RAMP_START_DAYS - RAMP_END_DAYS)
    return WEIGHT_EARLY + (WEIGHT_LATE - WEIGHT_EARLY) * share


def quote_probability(bid, ask):
    """Midpoint chance (0-1) of a usable quote, else None. Cents in."""
    if ask is None or not 0 < ask < 100:
        return None
    bid = bid or 0
    if bid > ask or ask - bid > MAX_SPREAD_CENTS:
        return None
    if bid < MIN_BID_CENTS and ask > CHEAP_ASK_CENTS:
        return None
    return (bid + ask) / 200.0


def _logit(p):
    p = min(max(p, P_FLOOR), P_CEIL)
    return math.log(p / (1.0 - p))


def _sigmoid(x):
    return 1.0 / (1.0 + math.exp(-max(min(x, 50.0), -50.0)))


def model_top_n(curve, rank):
    """The curve's P(pick <= N) for a player at this rank."""
    a, b = curve
    return _sigmoid(a + b * math.log(max(float(rank), 1.0)))


def blend_top_n(p_model, p_market, weight):
    return _sigmoid((1.0 - weight) * _logit(p_model) + weight * _logit(p_market))


def combined_rank(rank, quotes, curves, weight):
    """Where the blend puts a player, as a (fractional) rank.

    quotes: {N: market chance}. Each threshold with a fitted curve votes;
    their log-ranks are averaged. No usable quote returns the model's rank."""
    logs = []
    for n, p_market in quotes.items():
        curve = curves.get(int(n))
        if curve is None:
            continue
        p = blend_top_n(model_top_n(curve, rank), p_market, weight)
        logs.append((_logit(p) - curve[0]) / curve[1])
    return math.exp(sum(logs) / len(logs)) if logs else float(rank)


def combined_board(rows, quotes, curves, year, status=None, today=None):
    """The class of `year`, best first. Returns (entries, meta).

    rows:   prospect rows, after apply_draft_status()
    quotes: [{"espn_id", "n", "bid", "ask", "url"}] for that draft
    Each entry: {"row", "board_rank", "model_rank", "market": {...} | None}."""
    status = status or {}
    days = days_to_draft(status, today) if status.get("draft_year") == year else None
    weight = market_weight(days)

    pool = [p for p in rows if p.get("model_pick") is not None
            and int(p.get("draft_class") or 0) == int(year)]
    pool.sort(key=lambda p: float(p["model_pick"]))

    priced = {}
    for q in quotes or []:
        chance = quote_probability(q.get("bid"), q.get("ask"))
        if q.get("espn_id") and chance is not None and int(q["n"]) in curves:
            priced.setdefault(str(q["espn_id"]), {})[int(q["n"])] = (chance, q)

    entries = []
    for i, p in enumerate(pool):
        rank, mine = i + 1, priced.get(str(p.get("espn_id")) if p.get("espn_id") else "")
        market = None
        value = float(rank)
        if mine:
            value = combined_rank(rank, {n: c for n, (c, _) in mine.items()}, curves, weight)
            n = 5 if 5 in mine else min(mine)
            chance, q = mine[n]
            p_model = model_top_n(curves[n], rank)
            market = {"n": n, "chance": round(100 * chance, 1),
                      "model_chance": round(100 * p_model, 1),
                      "combined_chance": round(100 * blend_top_n(p_model, chance, weight), 1),
                      "bid": q.get("bid"), "ask": q.get("ask"), "url": q.get("url")}
        entries.append({"row": p, "model_rank": rank, "market": market, "_value": value})
    entries.sort(key=lambda e: (e["_value"], e["model_rank"]))
    for i, e in enumerate(entries):
        e["board_rank"] = i + 1
        del e["_value"]
    return entries, {"weight": round(weight, 2), "days_to_draft": days,
                     "priced": sum(1 for e in entries if e["market"])}
