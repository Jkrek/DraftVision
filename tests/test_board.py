"""Draft board: declarations, and Kalshi prices as an input to the order."""
import datetime
import json
import os
import sys
import tempfile

os.environ.setdefault("DV_EDGE_NO_WARMUP", "1")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
os.chdir(ROOT)

import build_prospect_cache as bpc
import draft_status as cli
import dv_board as b

CURVES = {5: (2.96, -2.2), 10: (4.6, -2.2)}


def _rows(n=130, year=2027, start=1):
    return [{"name": f"P{year}-{i}", "team": "Rice Owls", "espn_id": f"{year}{i}", "draft_class": year,
             "model_pick": float(start + i), "success_probability": 90.0 - i / 2,
             "pick_range_raw": {"lo": float(start + max(i - 5, 0)), "hi": float(start + i + 5)}}
            for i in range(n)]


def _status(*players):
    return {"draft_year": 2027, "draft_date": "2027-04-29",
            "players": [dict(name=n, team="Rice Owls", espn_id=i, status=s) for n, i, s in players]}


def _by_name(rows):
    return {p["name"]: p for p in rows}


def test_declared_joins_the_class_and_returning_leaves_it():
    rows = _rows() + _rows(year=2028)
    rows[130]["model_pick"] = 0.5  # the best 2028 player declares
    before = json.dumps(rows)
    out = _by_name(b.apply_draft_status(rows, _status(("P2028-0", "20280", "declared"),
                                                      ("P2027-0", "20270", "returning"))))
    assert json.dumps(rows) == before, "the caller's rows were edited"
    assert out["P2028-0"]["draft_class"] == 2027 and out["P2028-0"]["projected_pick"] == 1
    assert out["P2027-0"]["draft_class"] == 2028
    # everyone else in the class closes ranks, labels included
    assert out["P2027-1"]["projected_pick"] == 2
    assert out["P2027-1"]["draft_grade"] in ("Top 5 Pick", "Generational")
    assert out["P2027-9"]["pick_lo"] <= out["P2027-9"]["projected_pick"] <= out["P2027-9"]["pick_hi"]


def test_applying_twice_changes_nothing():
    st = _status(("P2028-0", "20280", "declared"), ("P2027-0", "20270", "returning"))
    once = b.apply_draft_status(_rows() + _rows(year=2028), st)
    assert b.apply_draft_status(once, st) == once


def test_undecided_and_unlisted_keep_their_class():
    out = _by_name(b.apply_draft_status(_rows(), _status(("P2027-3", "20273", "undecided"))))
    assert out["P2027-3"]["draft_class"] == 2027 and out["P2027-3"]["draft_status"] == "undecided"
    assert "draft_status" not in out["P2027-4"]


def test_same_name_different_player_is_not_moved():
    rows = _rows()
    rows[0]["espn_id"] = "999"
    out = b.apply_draft_status(rows, _status(("P2027-0", "20270", "returning")))
    assert out[0]["draft_class"] == 2027


def test_bad_status_file_leaves_the_board_alone():
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "s.json")
        assert b.load_status(path)["players"] == []
        for text in ("{", "[]", '{"players": [1]}'):
            with open(path, "w") as f:
                f.write(text)
            assert b.load_status(path)["players"] == [], text
    rows = _rows()
    assert b.apply_draft_status(rows, {"draft_year": None, "players": []}) is rows


def test_status_file_on_disk_is_well_formed():
    st = b.load_status()
    assert st["draft_year"] and st["draft_date"] and st["players"]
    keys = [b._key(e["name"], e["team"]) for e in st["players"]]
    assert len(keys) == len(set(keys)), "a player is listed twice"
    for e in st["players"]:
        assert e["source"].startswith("https://") and datetime.date.fromisoformat(e["date"]), e


def test_team_names_do_not_bleed_into_each_other():
    assert cli.team_matches("Texas Longhorns", "Texas")
    assert not cli.team_matches("Texas Tech Red Raiders", "Texas")
    assert not cli.team_matches("Oklahoma State Cowboys", "Oklahoma")


def test_weight_rises_as_the_draft_nears():
    assert b.market_weight(None) == b.market_weight(200) == b.market_weight(30) == 0.5
    assert 0.5 < b.market_weight(16) < 0.9
    assert abs(b.market_weight(2) - 0.9) < 1e-9 and abs(b.market_weight(-5) - 0.9) < 1e-9


def test_only_real_quotes_count():
    assert b.quote_probability(78, 89) == 0.835
    assert b.quote_probability(0, 3) == 0.015          # nobody wants him: a clear no
    assert b.quote_probability(0, 80) is None          # placeholder book
    assert b.quote_probability(1, 14) is None
    assert b.quote_probability(20, 60) is None
    assert b.quote_probability(None, None) is None
    assert b.quote_probability(50, 100) is None


def test_no_price_means_the_model_order():
    entries, meta = b.combined_board(_rows(), [], CURVES, 2027, _status())
    assert [e["board_rank"] for e in entries] == [e["model_rank"] for e in entries]
    assert meta["priced"] == 0 and all(e["market"] is None for e in entries)


def test_a_price_moves_a_player_toward_the_market():
    q = lambda pid, bid, ask: {"espn_id": pid, "n": 5, "bid": bid, "ask": ask}
    entries, meta = b.combined_board(_rows(), [q("202730", 80, 86), q("20271", 0, 2)], CURVES, 2027, _status())
    at = {e["row"]["name"]: e for e in entries}
    up, down = at["P2027-30"], at["P2027-1"]
    assert up["model_rank"] == 31 and up["board_rank"] < 12
    assert down["model_rank"] == 2 and down["board_rank"] > 4
    m = up["market"]
    assert m["model_chance"] < m["combined_chance"] < m["chance"]
    assert meta["priced"] == 2


def test_a_price_that_agrees_moves_nobody():
    pm = b.model_top_n(CURVES[5], 4)
    assert abs(b.combined_rank(4, {5: pm}, CURVES, 0.5) - 4) < 1e-6


def test_later_in_the_year_the_market_moves_him_further():
    ranks = [b.combined_rank(30, {5: 0.83}, CURVES, w) for w in (0.5, 0.7, 0.9)]
    assert ranks == sorted(ranks, reverse=True)


def test_other_drafts_are_left_out():
    entries, _ = b.combined_board(_rows() + _rows(year=2028), [], CURVES, 2027, _status())
    assert len(entries) == 130


def test_roster_request_asks_for_everyone():
    # ESPN stops at 100 players per team unless told otherwise
    assert "limit=" in bpc.ESPN_CFB_TEAM_ROSTER_URL.format(team_id=1)


def test_board_endpoint():
    import XGBOost as app
    import dv_edge
    c = app.app.test_client()
    dv_edge.BOARD_QUOTES_PATH = "/nonexistent"
    d = c.get("/api/board?class=2027&limit=20").get_json()
    top = [p for p in d["players"] if p["board_rank"] <= 20]
    assert [p["board_rank"] for p in top] == list(range(1, 21))
    names = {p["name"] for p in d["players"]}
    assert "Julian Sayin" not in names, "he went back to school"
    assert "Drew Mestemaker" in names, "he declared"
    assert all(p["pick_hi"] is None or p["pick_hi"] <= b.LAST_PICK for p in d["players"])
    assert d["market"]["state"] == "warming" and d["market"]["priced"] == 0
    assert c.get("/api/board?limit=x").status_code == 400

    real = dv_edge.top_n_quotes
    who = next(p for p in top if p["board_rank"] == 20)
    try:
        dv_edge.top_n_quotes = lambda rows, year: (
            [{"espn_id": who["espn_id"], "n": 5, "bid": 90, "ask": 94, "url": "u"}], {"state": "ok", "as_of": None})
        d = c.get("/api/board?class=2027&limit=20").get_json()
    finally:
        dv_edge.top_n_quotes = real
    moved = next(p for p in d["players"] if p["name"] == who["name"])
    assert moved["board_rank"] < 10 and moved["model_rank"] == 20 and moved["market"]["chance"] == 92.0


def test_field_holds_every_graded_player_once():
    import XGBOost as app
    r = app.app.test_client().get("/api/field")
    d = r.get_json()
    graded = [p for p in app._PROSPECT_CACHE if p.get("success_probability") is not None]
    assert len(d["players"]) == len(graded) and r.headers["ETag"]
    chances = [p[4] for p in d["players"]]
    assert chances == sorted(chances, reverse=True)
    smith = d["players"][0]
    assert smith[0] == "Jeremiah Smith" and d["teams"][smith[1]][0] == "Ohio State Buckeyes" and smith[5] == "4"
    assert all(len(p[7]) in (0, len(d["dates"])) for p in d["players"])


def test_field_file_keeps_known_numbers_and_drops_flat_lines():
    import dv_field
    with tempfile.TemporaryDirectory() as d:
        paths = []
        for i, (a, z) in enumerate(((10, 40), (11, 45), (10, 52))):
            paths.append(os.path.join(d, f"board_2026-09-0{i + 1}.json"))
            with open(paths[-1], "w") as f:
                json.dump({"players": [{"espn_id": "1", "success_probability": a},
                                       {"espn_id": "2", "success_probability": z}]}, f)
        out = os.path.join(d, "field.json")
        dv_field.build([{"espn_id": "1", "jersey": "7"}, {"espn_id": "2", "jersey": "9"}], out, paths)
        got = dv_field.build([{"espn_id": "1", "jersey": ""}, {"espn_id": "2", "jersey": "12"}], out, paths)
        assert got["jersey"] == {"1": "7", "2": "12"}
        assert list(got["lines"]) == ["2"] and len(got["lines"]["2"]) == 3
        assert got["dates"] == ["2026-09-01", "2026-09-02", "2026-09-03"]


def test_saved_quotes_stand_in_until_live_prices_arrive():
    import dv_edge
    now = datetime.datetime.now(datetime.timezone.utc)
    q = {"draft_year": 2027, "espn_id": "1", "n": 5, "bid": 40, "ask": 44, "url": "u"}
    path = dv_edge.BOARD_QUOTES_PATH
    with tempfile.TemporaryDirectory() as d:
        dv_edge.BOARD_QUOTES_PATH = os.path.join(d, "q.json")
        try:
            assert dv_edge.top_n_quotes([], 2027) == ([], {"state": "warming", "as_of": None, "saved": False})
            for age, kept in ((3, True), (30, False)):
                as_of = (now - datetime.timedelta(days=age)).isoformat()
                with open(dv_edge.BOARD_QUOTES_PATH, "w") as f:
                    json.dump({"as_of": as_of, "quotes": [q, dict(q, draft_year=2028)]}, f)
                quotes, info = dv_edge.top_n_quotes([], 2027)
                assert (quotes == [q]) is kept and info["saved"] is kept, age
                assert dv_edge.cache_control_for(info) == dv_edge.CACHE_CONTROL_NONE
        finally:
            dv_edge.BOARD_QUOTES_PATH = path


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
