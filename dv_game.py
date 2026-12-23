"""You vs. the agents: past draft decisions a visitor plays against recorded
agent runs from github.com/Jkrek/agentic-draft-room. Reads one file; no model
is ever called. Built by scripts/build_agent_game.py."""
import json
from functools import lru_cache

PATH = "training_data/agent_game.json"
OPENER = "2013-058"  # four pass catchers, one of them Travis Kelce


@lru_cache(maxsize=1)
def _data():
    with open(PATH, encoding="utf-8") as fh:
        d = json.load(fh)
    return {**d, "cases": {c["id"]: c for c in d["cases"]}}


def index():
    d = _data()
    return {"model": d["model"], "scores": d["scores"], "opener": OPENER, "cases": list(d["cases"])}


def case(case_id):
    """What a player may see before picking: no names, no year, no result."""
    c = _data()["cases"].get(case_id)
    return c and {"id": c["id"], "players": c["players"], "looks": c["looks"]}


def answer(case_id):
    c = _data()["cases"].get(case_id)
    return c and {"id": c["id"], "year": c["year"], "players": c["answer"], "agents": c["agents"]}


def install(app):
    from flask import jsonify

    def send(payload):
        if payload is None:
            return jsonify(error="No such case"), 404
        resp = jsonify(payload)
        resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp

    app.add_url_rule("/api/agent-game", "agent_game", lambda: send(index()))
    app.add_url_rule("/api/agent-game/<case_id>", "agent_game_case", lambda case_id: send(case(case_id)))
    app.add_url_rule("/api/agent-game/<case_id>/answer", "agent_game_answer", lambda case_id: send(answer(case_id)))
