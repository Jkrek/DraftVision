"""Everyone on one field: the data behind the home page's 15,000 dots.

Two things the board file does not carry live in training_data/field.json,
written by the weekly job (scripts/postprocess_board.py) and by
`python dv_field.py`:

  jersey  {espn_id: "4"}   his roster number, for the drawn jersey
  lines   {espn_id: "uvw"} his success chance on each weekly board, one
          character a week, for players who moved 3 points or more

payload() joins them to the board as short rows. No Flask import.
"""
import glob
import json
import os

from dv_population import FIRST_BOARD

FIELD_PATH = "training_data/field.json"
HISTORY_GLOB = "training_data/board_history/board_*.json"
MIN_MOVE = 3.0


def encode(pct):
    """0-100 as one printable character; a space means he was not graded."""
    return " " if pct is None else chr(35 + min(90, max(0, round(float(pct) * 0.9))))


def comparable(paths):
    """Weekly boards graded on today's scale."""
    return [p for p in paths if os.path.basename(p)[len("board_"):-len(".json")] >= FIRST_BOARD]


def history_lines(paths):
    """(dates, {espn_id: line}) from weekly snapshots, oldest first."""
    dates, weeks = [], []
    for path in sorted(paths):
        with open(path, encoding="utf-8") as fh:
            players = json.load(fh)["players"]
        dates.append(os.path.basename(path)[len("board_"):-len(".json")])
        weeks.append({str(p["espn_id"]): p.get("success_probability") for p in players if p.get("espn_id")})
    lines = {}
    for pid in set().union(*weeks) if weeks else ():
        vals = [w.get(pid) for w in weeks]
        seen = [v for v in vals if v is not None]
        if len(seen) > 2 and max(seen) - min(seen) >= MIN_MOVE:
            lines[pid] = "".join(encode(v) for v in vals)
    return dates, lines


def build(rows, path=FIELD_PATH, history=None):
    """Rewrite field.json. A number we already know is kept when a rebuild
    comes back without one."""
    jersey = load(path)["jersey"]
    for p in rows:
        if p.get("espn_id") and p.get("jersey"):
            jersey[str(p["espn_id"])] = str(p["jersey"])
    on_board = {str(p["espn_id"]) for p in rows if p.get("espn_id")}
    dates, lines = history_lines(comparable(glob.glob(HISTORY_GLOB)) if history is None else history)
    data = {"dates": dates,
            "jersey": {k: jersey[k] for k in sorted(jersey) if k in on_board},
            "lines": {k: lines[k] for k in sorted(lines) if k in on_board}}
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, path)
    return data


def load(path=FIELD_PATH):
    try:
        with open(path, encoding="utf-8") as fh:
            d = json.load(fh)
        return {"dates": list(d["dates"]), "jersey": dict(d["jersey"]), "lines": dict(d["lines"])}
    except (OSError, ValueError, KeyError, TypeError):
        return {"dates": [], "jersey": {}, "lines": {}}


def payload(rows, field):
    """Every graded player, best chance first, as
    [name, team index, position, class, chance, jersey, espn_id, line].
    `teams` holds [team, espn_team_id] once; rows point into it."""
    teams, at, out = [], {}, []
    for p in rows:
        if p.get("success_probability") is None:
            continue
        key = (p.get("team"), p.get("espn_team_id"))
        if key not in at:
            at[key] = len(teams)
            teams.append([p.get("team") or "", str(p.get("espn_team_id") or "")])
        pid = str(p.get("espn_id") or "")
        out.append([p.get("name"), at[key], p.get("position") or "", int(p.get("draft_class") or 0),
                    round(float(p["success_probability"]), 1), field["jersey"].get(pid, ""), pid,
                    field["lines"].get(pid, "")])
    out.sort(key=lambda r: -r[4])
    return {"dates": field["dates"], "teams": teams, "players": out}


if __name__ == "__main__":
    with open("training_data/prospect_cache.json", encoding="utf-8") as f:
        d = build(json.load(f)["prospects"])
    print(f"{FIELD_PATH}: {len(d['jersey'])} jersey numbers, {len(d['lines'])} lines over {len(d['dates'])} boards")
