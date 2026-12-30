"""NFL team colors and roster numbers for the mock draft's jerseys.

  python dv_nfl.py     rebuild training_data/nfl_teams.json from ESPN

The weekly job runs it. mock_payload() joins it to the depth charts so the
page can show a pick in his new jersey and where he lands on the chart. No
Flask import.
"""
import json
import os
import sys

import dv_team_needs

PATH = "training_data/nfl_teams.json"
# ESPN lists these by an accent; at home they wear the other color.
SWAPPED = {"New Orleans Saints", "Cincinnati Bengals"}
API = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams"


def build(get):
    """`get(url, params)` -> JSON. Raises when ESPN comes back incomplete, so
    a bad fetch never replaces a good file."""
    teams = {}
    for t in (x["team"] for x in get(API, {"limit": 40})["sports"][0]["leagues"][0]["teams"]):
        numbers = {}
        for group in get(f"{API}/{t['id']}/roster", {"limit": 500}).get("athletes", []):
            if group.get("position") == "practiceSquad":
                continue  # they give the number up when it is wanted
            for a in group.get("items", []):
                if a.get("jersey"):
                    numbers[str(a["jersey"])] = a["displayName"]
        if len(numbers) < 40:
            raise ValueError(f"{t['displayName']}: only {len(numbers)} numbered players")
        color, alt = t["color"], t.get("alternateColor") or "ffffff"
        if t["displayName"] in SWAPPED:
            color, alt = alt, color
        teams[t["displayName"]] = {"color": color, "alt": alt, "numbers": numbers}
    if len(teams) != 32:
        raise ValueError(f"{len(teams)} teams, expected 32")
    return teams


def load(path=PATH):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def mock_payload():
    """{season, teams: {full name: {color, alt, numbers, spots}}}. A spot is
    {pos, group, players: [{name, id, ends, apy}]}, starter first."""
    looks = load()
    chart = dv_team_needs.charts() or {"season": None, "teams": {}}
    names = set(looks) | set(chart["teams"])
    if not names:
        return None
    return {"season": chart["season"],
            "teams": {n: {**looks.get(n, {"color": None, "alt": None, "numbers": {}}),
                          "spots": chart["teams"].get(n, [])} for n in sorted(names)}}


def dress(payload):
    """A copy of dv_team_needs.team_payload() with the team's jersey colors and
    every listed player's number, for the depth chart page."""
    if not payload:
        return payload
    team = payload["team"]
    look = load().get(team["name"]) or {}
    worn = {who: n for n, who in (look.get("numbers") or {}).items()}
    spots = [{**s, "players": [{**p, "number": worn.get(p["name"])} for p in s["players"]]}
             for s in team["spots"]]
    return {**payload, "team": {**team, "color": look.get("color"), "alt": look.get("alt"), "spots": spots}}


def main():
    import requests

    def get(url, params):
        r = requests.get(url, params=params, timeout=30)
        r.raise_for_status()
        return r.json()

    try:
        teams = build(get)
    except Exception as exc:  # noqa: BLE001 — any failure keeps the old file
        print(f"NFL rosters not rebuilt ({exc}); {PATH} left unchanged")
        return 2
    tmp = PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(teams, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, PATH)
    print(f"{PATH}: {len(teams)} teams, {sum(len(t['numbers']) for t in teams.values())} numbers in use")
    return 0


if __name__ == "__main__":
    sys.exit(main())
