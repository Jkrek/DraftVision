#!/usr/bin/env python
"""Build training_data/enrichment.json — CFBD features for CURRENT players.

The v3 model features (dv_features.V3_FEATURES) include recruiting pedigree,
the years-in-college age proxy, all-position production composites and SP+.
Training rows get them from scripts/build_training_data.py; live /predict
requests get them from this file, merged in XGBOost.build_success_features
(hot-reloaded by mtime). Players absent from this file degrade gracefully:
their new feature columns are NaN and the NaN-native ensemble grades them on
whatever it can see — exactly how unmatched players look in training.

Mapping:  "Name|Team"  (prospect-cache identity: ESPN display name + ESPN team
name, e.g. "Jeremiah Smith|Ohio State Buckeyes") →
  espn_id       — whose record this is; serving looks players up by it first,
  stars / rating / national_rank / recruit_year  — CFBD /recruiting/players,
      the last five classes,
  sp_plus       — the team's SP+ rating for the latest finished season
      (latest_season(), else the one before),
  prod_fs_raw / prod_car_raw / car_seasons / fs_season — production composites
      (dv_features.production_composite) from CFBD /stats/player/season for the
      latest finished season (else the one before) and the career to date.
      Raw values on purpose: serving z-scores them with the FROZEN training
      stats in models/feature_stats.json.

How records are joined. CFBD and ESPN share athlete and team ids, so ids come
first. Schools are never matched by one name containing another: until
2026-12-23 that gave Eastern Michigan Michigan's rating, Miami (OH) Miami's and
Colorado's Buffaloes Buffalo's. Without an id a player needs the same name AND
the same school, or (transfers) the same name and position group with nobody
else on a roster sharing that name. A record belongs to one player only.

Player universe: --players FILE (rosters from build_prospect_cache.py
--rosters-only), else the current board. The weekly job passes the rosters:
reading last week's board left every newly listed player with no record.
CFBD responses are cached under /tmp/dv_training_cache/cfbd/; the API key is
read from .env at runtime and never stored.

Run: .venv/bin/python scripts/build_enrichment.py [--players rosters.json]
"""

import argparse
import json
import math
import os
import sys
from collections import Counter
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(HERE)
sys.path.insert(0, REPO_ROOT)
sys.path.insert(0, HERE)

import build_training_data as btd
from dv_features import production_composite, _composite_group

PROSPECT_CACHE_PATH = os.path.join(REPO_ROOT, "training_data", "prospect_cache.json")
OUT_PATH = os.path.join(REPO_ROOT, "training_data", "enrichment.json")



def latest_season(today=None):
    """The newest season whose regular season is over: this year's from
    December on. The models learned a player's FINAL season (draft year - 1),
    so the class being drafted next must be described by the season it just
    played. A part-played season would read as a weak year and is not used."""
    today = today or datetime.now(timezone.utc).date()
    return today.year if today.month == 12 else today.year - 1


SEASON = latest_season()
RECRUIT_CLASSES = range(SEASON - 4, SEASON + 1)  # current rosters: 5th-years to true freshmen
STAT_SEASONS = range(SEASON - 6, SEASON + 1)     # career window for anyone on a current roster
SP_SEASONS = (SEASON, SEASON - 1)
DRAFT_ANCHOR = SEASON + 1                        # stats_for(D) uses seasons D-1, then D-2
# A finished season lists over 10,000 athletes. Far fewer means the source has
# not published it, and reading that as "nobody produced" would sink everyone.
MIN_SEASON_ATHLETES = 5000

# Below this share of matching names, a source's athlete ids are not ESPN's.
MIN_ID_AGREEMENT = 0.8


def _clean(v):
    """np/NaN -> None for JSON; round floats for a compact file."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return v
    if not math.isfinite(f):
        return None
    return round(f, 4)


_norm = btd._normalize_team


def _last(name):
    return (btd.norm_name(name).split() or [""])[-1]


# ── Loading ───────────────────────────────────────────────────────────────────
def load_recruits():
    return [r for y in RECRUIT_CLASSES for r in btd._cfbd_get("/recruiting/players", {"year": y})]


def load_stats():
    """{athlete id: {season: (name, school, {stat: value})}}"""
    out = {}
    for y in STAT_SEASONS:
        for r in btd._cfbd_get("/stats/player/season", {"year": y}):
            key = btd._STAT_KEY.get((r["category"], r["statType"]))
            v = btd._num(r["stat"])
            if key is None or not math.isfinite(v):
                continue
            row = out.setdefault(str(r["playerId"]), {}).setdefault(y, (r["player"], r["team"], {}))
            row[2][key] = row[2].get(key, 0.0) + v
    n = sum(SEASON in seasons for seasons in out.values())
    print(f"  {SEASON} season stats: {n} athletes")
    if n < MIN_SEASON_ATHLETES:
        raise SystemExit(f"✗ ABORT: too few athletes for a finished {SEASON} season — existing file kept")
    return out


def load_sp_latest():
    sp = {}
    for y in SP_SEASONS:
        for r in btd._cfbd_get("/ratings/sp", {"year": y}):
            if r.get("team") and r.get("rating") is not None:
                sp.setdefault(_norm(r["team"]), float(r["rating"]))
        print(f"  SP+ {y}: {len(sp)} teams so far")
    return sp


# ── Joining ───────────────────────────────────────────────────────────────────
def school_finder(teams):
    """(ESPN team name, ESPN team id) -> CFBD school name, normalized, or None.

    ESPN's name is the school plus a mascot ("Michigan State Spartans"), so the
    school is the LONGEST CFBD name it starts with. The list has every division,
    so "Michigan Tech" beats "Michigan". An id wins only if its school fits."""
    by_id = {str(t["id"]): _norm(t["school"]) for t in teams if t.get("school")}
    names = sorted(set(by_id.values()), key=len, reverse=True)

    def find(team, team_id=None):
        t = _norm(team)
        fits = [n for n in names if t == n or t.startswith(n + " ")]
        mine = by_id.get(str(team_id)) if team_id else None
        if mine and mine in fits:
            return mine
        if fits:
            return fits[0]
        # spelled differently in the two sources ("UL Monroe" / "Louisiana Monroe")
        return mine if mine and set(mine.split()) & set(t.split()) else None

    return find


def ids_are_espns(pairs, label):
    """Do the ids shared by both sources carry the same names?"""
    if not pairs:
        print(f"  {label}: no shared athlete ids — joining on name and school")
        return False
    same = sum(_last(a) == _last(b) for a, b in pairs) / len(pairs)
    print(f"  {label}: {len(pairs)} shared athlete ids, {same:.1%} with the same last name")
    return same >= MIN_ID_AGREEMENT


def match_recruits(players, schools, recruits):
    """{player index: (recruit, how)}; every recruit goes to one player at most."""
    by_name, by_athlete = btd.defaultdict(list), {}
    for i, r in enumerate(recruits):
        by_name[btd.norm_name(r.get("name"))].append(i)
        if r.get("athleteId"):
            by_athlete.setdefault(str(r["athleteId"]), []).append(i)
    names = {str(p["espn_id"]): p["name"] for p in players if p.get("espn_id")}
    use_ids = ids_are_espns([(names[a], recruits[i]["name"]) for a, idx in by_athlete.items()
                             if a in names for i in idx], "recruiting")

    def best(idx):  # high-school record first, then the higher rating
        return min(idx, key=lambda i: (recruits[i].get("recruitType") != "HighSchool",
                                       -(btd._num(recruits[i].get("rating")) or 0)))

    out, taken = {}, set()

    def give(n, idx, how):
        out[n] = (recruits[best(idx)], how)
        taken.update(idx)

    if use_ids:
        for n, p in enumerate(players):
            idx = [i for i in by_athlete.get(str(p.get("espn_id") or ""), [])
                   if _last(recruits[i]["name"]) == _last(p["name"])]
            if idx:
                give(n, idx, "id")

    def free(p):
        """Same-named records that are nobody else's."""
        return [i for i in by_name.get(btd.norm_name(p["name"]), []) if i not in taken
                and not (use_ids and str(recruits[i].get("athleteId") or "") in names
                         and str(recruits[i]["athleteId"]) != str(p.get("espn_id") or ""))]

    for n, p in enumerate(players):
        if n not in out and schools[n]:
            idx = [i for i in free(p) if _norm(recruits[i].get("committedTo") or "") == schools[n]]
            if idx:
                give(n, idx, "school")

    left = btd.defaultdict(list)
    for n, p in enumerate(players):
        if n not in out:
            left[btd.norm_name(p["name"])].append(n)
    namesakes = {btd.norm_name(p["name"]) for n, p in enumerate(players) if n in out}
    for nm, ns in left.items():
        if len(ns) != 1 or nm in namesakes:
            continue  # two players, one name: a guess would be wrong half the time
        n, p = ns[0], players[ns[0]]
        grp = btd._DRAFT_POS_GROUP.get(str(p.get("position") or "").upper())
        idx = [i for i in free(p) if grp and btd._REC_POS_GROUP.get(
            str(recruits[i].get("position") or "").upper(), "OTHER") in (grp, "ATH")]
        if idx and sum(recruits[i].get("recruitType") == "HighSchool" for i in idx) <= 1:
            give(n, idx, "pos")
    return out


def match_stats(players, schools, stats):
    """{player index: athlete id in stats}"""
    names = {str(p["espn_id"]): p["name"] for p in players if p.get("espn_id")}
    use_ids = ids_are_espns([(names[a], next(iter(s.values()))[0]) for a, s in stats.items() if a in names],
                            "season stats")
    by_key = btd.defaultdict(set)
    for a, seasons in stats.items():
        for nm, school, _ in seasons.values():
            by_key[(btd.norm_name(nm), _norm(school))].add(a)
    out = {}
    for n, p in enumerate(players):
        eid = str(p.get("espn_id") or "")
        if use_ids and eid in stats and _last(next(iter(stats[eid].values()))[0]) == _last(p["name"]):
            out[n] = eid
            continue
        hits = [a for a in by_key.get((btd.norm_name(p["name"]), schools[n]), ())
                if not (use_ids and a in names)]
        if len(hits) == 1:
            out[n] = hits[0]
    return out


def enrich(players, recruits, stats, sp, teams):
    """{"Name|Team": entry} for every player with anything to add."""
    find = school_finder(teams)
    schools = [find(p["team"], p.get("team_id") or p.get("espn_team_id")) for p in players]
    unknown = sorted({p["team"] for p, s in zip(players, schools) if not s})
    if unknown:
        print(f"  schools not found: {unknown}")
    recs, stat_ids = match_recruits(players, schools, recruits), match_stats(players, schools, stats)

    out = {}
    for n, p in enumerate(players):
        key = f"{p['name']}|{p['team']}"
        if key in out:
            continue
        rec, how = recs.get(n, (None, "none"))
        seasons = stats.get(stat_ids.get(n), {})
        # stats_for owns the final-season/career arithmetic the models trained
        # on; it gets this one athlete, already identified
        st = btd.stats_for({btd.norm_name(p["name"]): [(y, 0, "x") for y in seasons]},
                           {0: {y: s[2] for y, s in seasons.items()}}, p["name"], "x", DRAFT_ANCHOR)
        grp = _composite_group(str(p.get("position") or "").upper())
        entry = {
            "stars":         _clean(btd._num(rec.get("stars"))) if rec else None,
            "rating":        _clean(btd._num(rec.get("rating"))) if rec else None,
            "national_rank": _clean(btd._num(rec.get("ranking"))) if rec else None,
            "recruit_year":  int(rec["year"]) if rec else None,
            "match_type":    how,
            "sp_plus":       _clean(sp.get(schools[n])),
            "prod_fs_raw":   _clean(production_composite(grp, {k: st.get("fs_" + k) for k in btd.FS_STATS})),
            "prod_car_raw":  _clean(production_composite(grp, {k: st.get("car_" + k) for k in btd.FS_STATS})),
            "car_seasons":   _clean(st.get("car_seasons")),
            "fs_season":     f"{SEASON}_or_{SEASON - 1}" if math.isfinite(btd._num(st.get("fs_pass_yds"))) else None,
        }
        if all(entry[k] is None for k in ("stars", "rating", "national_rank", "sp_plus",
                                          "prod_fs_raw", "prod_car_raw", "car_seasons")):
            continue  # nothing to enrich — omit so lookups stay honest NaN
        entry["espn_id"] = str(p.get("espn_id") or "") or None
        out[key] = entry
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--players", default=PROSPECT_CACHE_PATH,
                    help="rosters from build_prospect_cache.py --rosters-only (default: the current board)")
    args = ap.parse_args()
    with open(args.players) as fh:
        players = [p for p in json.load(fh)["prospects"] if p.get("name") and p.get("team")]
    print(f"Player universe: {len(players)} ({args.players})")

    out = enrich(players, load_recruits(), load_stats(), load_sp_latest(), btd._cfbd_get("/teams", {}))
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": f"CFBD recruiting {RECRUIT_CLASSES[0]}-{RECRUIT_CLASSES[-1]}, /stats/player/season "
                  f"{STAT_SEASONS[0]}-{SEASON}, /ratings/sp {SEASON} (fallback {SEASON - 1})",
        "key": "Name|Team (prospect-cache identity)",
        "players": out,
    }
    tmp = OUT_PATH + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(payload, fh, separators=(",", ":"))
    os.replace(tmp, OUT_PATH)

    n = max(len(out), 1)
    print(f"\nWrote {OUT_PATH}: {len(out)} enriched of {len(players)} players")
    print(f"  recruiting: {dict(Counter(e['match_type'] for e in out.values()))}")
    for label, k in (("production", "prod_car_raw"), ("sp+", "sp_plus")):
        hit = sum(e[k] is not None for e in out.values())
        print(f"  {label}: {hit} ({hit / n:.1%})")
    for probe in ("Jeremiah Smith|Ohio State Buckeyes", "Dylan Stewart|South Carolina Gamecocks",
                  "David Stone|Oklahoma Sooners"):
        print(f"  {probe}: {json.dumps(out.get(probe))}")


if __name__ == "__main__":
    main()
