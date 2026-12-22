#!/usr/bin/env python3
"""School names and colors for every college team, from ESPN's team list.

  python scripts/build_teams.py

Writes src/lib/teams.json: {espn_team_id: [school, color, second color]}.
The jerseys and player pages are drawn from it. Colors rarely change; run it
again when a school rebrands or a new one joins the board.
"""
import json
import os

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams"
OUT = os.path.join(ROOT, "src/lib/teams.json")


def main():
    teams = {}
    for page in range(1, 20):
        r = requests.get(URL, params={"limit": 1000, "page": page}, timeout=30)
        r.raise_for_status()
        rows = r.json()["sports"][0]["leagues"][0]["teams"]
        if not rows:
            break
        for t in (x["team"] for x in rows):
            teams[t["id"]] = [t.get("location") or t["displayName"], t.get("color"), t.get("alternateColor")]
    if len(teams) < 300:
        raise SystemExit(f"only {len(teams)} teams came back; {OUT} left unchanged")
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(teams[k], ensure_ascii=False)}"
                                    for k in sorted(teams, key=int)) + "\n}\n")
    print(f"{len(teams)} teams, {sum(bool(v[1]) for v in teams.values())} with colors")


if __name__ == "__main__":
    main()
