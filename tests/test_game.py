"""You vs. the agents: what is shown before a pick, and what it is scored on."""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

import dv_game


def test_a_case_gives_nothing_away_before_the_pick():
    for case_id in dv_game.index()["cases"]:
        shown = json.dumps(dv_game.case(case_id))
        assert set(dv_game.case(case_id)) == {"id", "players", "looks"}
        for p in dv_game.answer(case_id)["players"]:
            assert p["name"] not in shown and f'"{p["school"]}"' not in shown, case_id


def test_every_case_can_be_won_and_lost_and_every_agent_played_it():
    idx = dv_game.index()
    assert idx["opener"] in idx["cases"] and len(idx["cases"]) == len(set(idx["cases"])) > 200
    for case_id in idx["cases"]:
        a = dv_game.answer(case_id)
        assert 0 < sum(p["hit"] for p in a["players"]) < 4
        assert set(a["agents"]) == set(idx["scores"])
        assert all(0 <= r["pick"] < 4 for r in a["agents"].values())


def test_unknown_cases_are_404():
    from flask import Flask
    app = Flask(__name__)
    dv_game.install(app)
    c = app.test_client()
    assert c.get("/api/agent-game").status_code == 200
    assert c.get("/api/agent-game/nope").status_code == c.get("/api/agent-game/nope/answer").status_code == 404
    assert "name" not in c.get(f"/api/agent-game/{dv_game.OPENER}").get_json()["players"][0]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
