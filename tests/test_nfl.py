"""Mock draft data: NFL colors and numbers, depth charts, exact positions."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import dv_board
import dv_nfl
import dv_team_needs as tn


def fake_espn(short=False):
    def get(url, _params):
        if url.endswith("/teams"):
            return {"sports": [{"leagues": [{"teams": [
                {"team": {"id": str(i), "displayName": name, "color": "111111", "alternateColor": "eeeeee"}}
                for i, name in enumerate(tn.TEAM_NAMES.values())]}]}]}
        n = 10 if short else 50
        return {"athletes": [
            {"position": "offense", "items": [{"displayName": f"P{i}", "jersey": str(i)} for i in range(n)]},
            {"position": "practiceSquad", "items": [{"displayName": "Extra", "jersey": "99"}]}]}
    return get


def test_build_reads_every_team_and_skips_the_practice_squad():
    teams = dv_nfl.build(fake_espn())
    assert set(teams) == set(tn.TEAM_NAMES.values())
    assert "99" not in teams["Dallas Cowboys"]["numbers"]
    assert teams["Dallas Cowboys"]["color"] == "111111"
    assert teams["New Orleans Saints"]["color"] == "eeeeee"  # they wear black, not gold


def test_the_depth_chart_gets_colors_and_numbers():
    for abbr in ("CIN", "LA", "WAS"):
        plain = tn.team_payload(abbr)
        out = dv_nfl.dress(plain)
        starters = [s["players"][0] for s in out["team"]["spots"]]
        assert out["team"]["color"] and sum(p["number"] is not None for p in starters) > len(starters) * 0.8
        assert "number" not in plain["team"]["spots"][0]["players"][0], "the cached chart must not change"
    assert dv_nfl.dress(None) is None


def test_a_short_roster_is_refused():
    try:
        dv_nfl.build(fake_espn(short=True))
    except ValueError:
        return
    raise AssertionError("a ten-man roster was accepted")


def test_payload_covers_every_team_with_the_same_groups_as_the_needs():
    mock, needs = dv_nfl.mock_payload(), tn.needs_payload()
    assert set(mock["teams"]) == set(tn.TEAM_NAMES.values()) == set(needs["teams"])
    groups = {g for t in needs["positions"].values() for g in t}
    for name, t in mock["teams"].items():
        assert t["color"] and len(t["numbers"]) >= 40, name
        assert {s["group"] for s in t["spots"]} <= groups, name
        assert all(s["players"] for s in t["spots"]), name


def test_exact_positions_only_replace_vague_ones():
    exact = {"1": "CB"}
    assert dv_board.exact_position({"espn_id": "1", "position": "DB"}, exact) == "CB"
    assert dv_board.exact_position({"espn_id": "1", "position": "WR"}, exact) == "WR"
    assert dv_board.exact_position({"espn_id": "2", "position": "DB"}, exact) == "DB"
    known = {k for k in tn.needs_payload()["positions"]}
    assert dv_board.load_positions() and set(dv_board.load_positions().values()) <= known


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
