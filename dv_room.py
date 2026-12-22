"""First-round scenario builder. Only the CLI loads an LLM. The web worker reads exact replays."""
import csv
import json
from functools import lru_cache
from pathlib import Path

import dv_team_needs
import dv_tools
from dv_council import fingerprint, replay

ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / "models" / "draft_room.json"
ROLES = {"Production scout": "Production", "Team scout": "Contracts",
         "Historical scout": "History", "Athletic scout": "Athletics"}


@lru_cache(maxsize=1)
def history():
    with (ROOT / "training_data/combine_outcomes.csv").open() as file:
        return [(int(r["consensus_rank"]), r["position"], int(r["nfl_success"]))
                for r in csv.DictReader(file)
                if r["draft_year"] and 2010 <= int(r["draft_year"]) <= 2020
                and r["consensus_rank"] and r["nfl_success"] in {"0", "1"}]


@lru_cache(maxsize=1)
def archive():
    return json.loads(ARCHIVE.read_text()) if ARCHIVE.exists() else {}


def fit(player, groups):
    matches = [g for g in groups if player["position"] in
               dv_tools.POSITION_GROUPS.get(g["group"], {g["group"]})]
    if not matches:
        return None, 0
    def pressure(g):
        return dv_team_needs.need_score(dict(starters=g["starters"],
                                             expiring=g["contract_ends_this_season"],
                                             next=g["contract_ends_next_season"]))
    best = max(matches, key=pressure)
    return best, pressure(best)


def scenario(team, pick):
    if not isinstance(team, str) or team not in dv_team_needs.TEAM_NAMES:
        raise ValueError("Select an NFL team")
    if type(pick) is not int or not 1 <= pick <= 32:
        raise ValueError("Pick must be an integer from 1 to 32")
    calls = []

    def read(name, **args):
        data = dv_tools.call(name, args)
        if calls and calls[0]["date"] != data["board_generated_at"]:
            raise ValueError("Board updated. Try again.")
        calls.append(dict(tool=name, date=data["board_generated_at"], args=args))
        return data["result"]

    team_data = read("get_team_needs", team=team)
    year = team_data["draft_year"]
    board = read("query_board", draft_class=year, limit=50, verified_only=True)["players"]
    # Hypothetical availability, never a claim that anyone will be available.
    pool = [p for p in board if p["projected_pick"] >= pick and p["success_probability"] is not None]
    if len(pool) < 4:
        raise ValueError("Too few verified players for this scenario")
    shortlist = pool[:3]
    other = max(pool[3:], key=lambda p: (fit(p, team_data["position_groups"])[1],
                                       p["success_probability"]))
    shortlist.append(other)
    ids = [p["player_id"] for p in shortlist]
    players = read("compare_players", players=ids)["players"]
    if any(p["data_source"] != "espn_live" or p["draft_class"] != year or
           p["player_id"] != key or p["projected_pick"] < pick
           for p, key in zip(players, ids)) or len(players) != 4:
        raise ValueError("Inconsistent board. Try again.")
    card = read("get_model_card")
    for player in players:
        group, pressure = fit(player, team_data["position_groups"])
        player["fit"] = group
        player["pressure"] = pressure
        # Comparison band is descriptive. Different ranking systems and eras limit transfer.
        matched = [y for rank, pos, y in history() if pos == player["position"]
                   and abs(rank - player["projected_pick"]) <= 15]
        player["cohort"] = dict(n=len(matched), successes=sum(matched) if len(matched) >= 5 else None)
    leader = max(range(4), key=lambda i: players[i]["success_probability"])
    return dict(team=team, name=team_data["name"], pick=pick, year=year, players=players,
                baseline=leader, sources=calls, board_date=calls[0]["date"],
                coverage=card.get("pick_range", {}).get("measured_coverage_top64"),
                model=card["model_version"])


def make_case(room):
    rows = room["players"]
    def lines(fn):
        return " | ".join(f"{p['name']} {fn(p)}" for p in rows)
    def cohort(p):
        c = p["cohort"]
        return f"{c['successes']}/{c['n']} successes" if c["successes"] is not None else "small sample"
    return dict(options=[p["name"] for p in rows], chair="General manager", roles=ROLES,
                goal="choose the most likely NFL starter. Use contract pressure to break close ties.",
                brief=f"{room['name']}, {room['year']}, pick {room['pick']}, board {room['board_date']}. "
                      + lines(lambda p: f"{p['position']} projected {p['projected_pick']}, "
                                        f"starter {p['success_probability']}%"),
                records={"Production": lines(lambda p: f"score {p['production_score']}, games {p['games_played']}"),
                         "Contracts": lines(lambda p: f"pressure {p['pressure']:.2f}/1" if p["fit"] else "unknown"),
                         "History": "2010–20 same position, consensus rank within 15 of projection. " + lines(cohort),
                         "Athletics": "Comparable verified combine measurements unavailable. Do not infer speed."})


def report(team, pick):
    room = scenario(team, pick)
    case = make_case(room)
    room["case"] = case
    room["analysis"] = replay(case, archive())
    room["case_id"] = fingerprint(case)[:12]
    return room


def looks(player_id):
    """What the page needs to draw him: ids and jersey number. Kept out of the
    recorded case, so saved runs still match their evidence."""
    try:
        row = dv_tools.board_row(player_id)
    except dv_tools.ToolError:
        return {}
    return {k: row[k] for k in ("espn_id", "espn_team_id", "jersey") if row.get(k)}


def install(app):
    from flask import jsonify, request

    @app.get("/api/draft-room")
    def room_endpoint():
        try:
            team = request.args.get("team", "NO")
            pick = int(request.args.get("pick", "7"))
            if request.args.get("snapshot") == "1":
                result = archive_examples().get(f"{team}:{pick}")
                if not result:
                    raise ValueError("Unknown snapshot")
                result["snapshot"] = True
            else:
                result = report(team, pick)
            for p in result["players"]:
                p.update(looks(p["player_id"]))
        except (ValueError, TypeError):
            return jsonify(error="Use a valid team and pick from 1–32 with enough verified prospects."), 400
        return jsonify(result)

    @app.get("/api/draft-room/teams")
    def room_teams():
        return jsonify(teams=dv_team_needs.TEAM_NAMES)


def archive_examples():
    path = ROOT / "models" / "room_examples.json"
    return json.loads(path.read_text()) if path.exists() else {}
