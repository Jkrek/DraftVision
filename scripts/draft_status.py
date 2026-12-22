#!/usr/bin/env python3
"""Record who has declared for the draft and who is going back to school.

  python scripts/draft_status.py list
      The best-ranked players of the class with no announcement on file.
  python scripts/draft_status.py set "Arch Manning" declared --team Texas \\
      --date 2027-01-05 --source https://...
      Statuses: declared, returning, undecided.

Record announcements only, with a link to the report; never a guess. Writes
training_data/draft_status.json, which the API picks up without a restart and
the weekly rebuild applies again (dv_board.apply_draft_status).
"""
import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from dv_board import (DECLARED, RETURNING, STATUS_PATH, STATUSES,  # noqa: E402
                      apply_draft_status, find_status, load_status, norm_name,
                      status_index)

CACHE = "training_data/prospect_cache.json"


def team_matches(full, short):
    """'Texas' is the Longhorns, not Texas Tech or Texas A&M."""
    full, short = (full or "").lower(), (short or "").lower()
    if full == short:
        return True
    rest = full[len(short):] if full.startswith(short + " ") else None
    return rest is not None and not re.match(r" (state|tech|a&m|southern|st\b)", rest)


def find(rows, name, team=None):
    hits = [p for p in rows if norm_name(p["name"]) == norm_name(name)]
    return [p for p in hits if team_matches(p["team"], team)] if team else hits


def save(status, path=STATUS_PATH):
    order = {DECLARED: 0, RETURNING: 1}
    status["players"].sort(key=lambda e: (order.get(e["status"], 2), e["name"]))
    head = {k: v for k, v in status.items() if k != "players"}
    body = ",\n".join("  " + json.dumps(e, ensure_ascii=False) for e in status["players"])
    text = json.dumps(head, indent=1, ensure_ascii=False)[:-2] + ',\n "players": [\n' + body + "\n ]\n}\n"
    json.loads(text)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    ls = sub.add_parser("list")
    ls.add_argument("--limit", type=int, default=30)
    st = sub.add_parser("set")
    st.add_argument("name")
    st.add_argument("status", choices=STATUSES)
    st.add_argument("--team")
    st.add_argument("--date")
    st.add_argument("--source", required=True)
    args = ap.parse_args()

    os.chdir(ROOT)
    with open(CACHE, encoding="utf-8") as fh:
        rows = json.load(fh)["prospects"]
    status = load_status()
    idx = status_index(status)

    if args.cmd == "list":
        cls = [p for p in apply_draft_status(rows, status)
               if p.get("draft_class") == status["draft_year"] and p.get("projected_pick")]
        cls.sort(key=lambda p: p["model_pick"])
        shown = 0
        for p in cls:
            if find_status(idx, p) or shown >= args.limit:
                continue
            print(f"{p['projected_pick']:>4}  {p['name']}, {p['position']}, {p['team']} ({p.get('class_year')})")
            shown += 1
        return 0

    hits = find(rows, args.name, args.team)
    if len(hits) != 1:
        print(f"{len(hits)} players match {args.name!r}" + (f" at {args.team}" if args.team else ""))
        for p in hits:
            print(f"  {p['name']}, {p['position']}, {p['team']}")
        return 1
    p = hits[0]
    entry = {"name": p["name"], "team": p["team"], "espn_id": p.get("espn_id"),
             "status": args.status, "date": args.date, "source": args.source}
    status["players"] = [e for e in status["players"]
                         if (e["name"], e["team"]) != (p["name"], p["team"])] + [entry]
    save(status)
    print(f"{p['name']} ({p['team']}): {args.status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
