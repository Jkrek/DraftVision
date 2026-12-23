"""Who is who: recruiting, stats, team ratings and tiers must belong to the
player and school they are shown on. Every case here was wrong on the board of
2026-12-22, when schools were matched by one name containing another."""
import json
import os
import sys
import tempfile

os.environ.setdefault("DV_EDGE_NO_WARMUP", "1")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
os.chdir(ROOT)

import build_enrichment as be
import build_prospect_cache as bpc
import monitor_board as mb
from dv_tiers import classify_college_tier as tier

TEAMS = [{"id": i, "school": s} for i, s in (
    (130, "Michigan"), (127, "Michigan State"), (2199, "Eastern Michigan"), (2392, "Michigan Tech"),
    (2390, "Miami"), (193, "Miami (OH)"), (38, "Colorado"), (2084, "Buffalo"), (8, "Arkansas"),
    (2579, "South Carolina"), (48, "Delaware"), (254, "Utah"))]
SP = {"michigan": 12.4, "michigan state": -3.0, "miami": 20.7, "buffalo": -7.5, "colorado": 1.0,
      "south carolina": 5.9, "delaware": -10.9, "utah": 22.2}


def _p(name, team, tid, eid, pos="DE"):
    return {"name": name, "team": team, "team_id": str(tid), "espn_id": str(eid), "position": pos}


def _rec(name, committed, year, stars, rank, athlete=None, pos="DL"):
    return {"name": name, "committedTo": committed, "year": year, "stars": stars, "rating": 0.9,
            "ranking": rank, "athleteId": athlete, "position": pos, "recruitType": "HighSchool"}


STEWARTS = [_p("Dylan Stewart", "Delaware Blue Hens", 48, 5296334, "OL"),
            _p("Dylan Stewart", "South Carolina Gamecocks", 2579, 5079709)]


def test_a_school_never_borrows_a_bigger_schools_rating():
    find = be.school_finder(TEAMS)
    for team, tid, school, rating in (
            ("Michigan Wolverines", 130, "michigan", 12.4),
            ("Michigan State Spartans", 127, "michigan state", -3.0),
            ("Eastern Michigan Eagles", 2199, "eastern michigan", None),
            ("Michigan Tech Huskies", 2392, "michigan tech", None),
            ("Miami (OH) RedHawks", 193, "miami (oh)", None),
            ("Colorado Buffaloes", 38, "colorado", 1.0)):
        assert find(team, tid) == school
        assert find(team, None) == school, "the name alone must give the same school"
        assert SP.get(find(team, tid)) == rating


def test_an_id_that_points_at_another_school_is_not_trusted():
    assert be.school_finder(TEAMS)("Utah Utes", 130) == "utah"
    assert be.school_finder(TEAMS)("Nowhere Nobodies", 999) is None


def test_two_players_with_one_name_keep_their_own_recruiting():
    recs = [_rec("Dylan Stewart", "Delaware", 2025, 3, 2110), _rec("Dylan Stewart", "South Carolina", 2024, 5, 20)]
    for order in (STEWARTS, STEWARTS[::-1]):
        out = be.enrich(order, recs, {}, SP, TEAMS)
        sc, de = out["Dylan Stewart|South Carolina Gamecocks"], out["Dylan Stewart|Delaware Blue Hens"]
        assert (sc["stars"], sc["recruit_year"], sc["sp_plus"], sc["espn_id"]) == (5, 2024, 5.9, "5079709")
        assert (de["stars"], de["sp_plus"]) == (3, -10.9)


def test_a_record_already_claimed_is_not_handed_to_a_namesake():
    out = be.enrich(STEWARTS, [_rec("Dylan Stewart", "Delaware", 2025, 3, 2110)], {}, SP, TEAMS)
    assert out["Dylan Stewart|South Carolina Gamecocks"]["stars"] is None


def test_the_athlete_id_follows_a_transfer():
    p = _p("John Henry Daley", "Michigan Wolverines", 130, 77)
    recs = [_rec("John Henry Daley", "BYU", 2022, 3, 900, athlete="77")] + [
        _rec(f"P {i}", "Utah", 2024, 3, i, athlete=str(1000 + i)) for i in range(5)]
    others = [_p(f"P {i}", "Utah Utes", 254, 1000 + i) for i in range(5)]
    stats = {"77": {be.SEASON: ("John Henry Daley", "Utah", dict.fromkeys(be.btd.FS_STATS, 1.0))}}
    e = be.enrich([p] + others, recs, stats, SP, TEAMS)["John Henry Daley|Michigan Wolverines"]
    assert e["match_type"] == "id" and e["stars"] == 3 and e["car_seasons"] == 1 and e["prod_fs_raw"] is not None


def test_the_season_rolls_over_when_it_is_finished():
    from datetime import date
    for day, season in ((date(2026, 11, 30), 2025), (date(2026, 12, 1), 2026), (date(2027, 1, 5), 2026),
                        (date(2027, 4, 29), 2026), (date(2027, 9, 7), 2026)):
        assert be.latest_season(day) == season
    assert (be.DRAFT_ANCHOR, be.STAT_SEASONS[-1], be.SP_SEASONS[0]) == (be.SEASON + 1, be.SEASON, be.SEASON)


def test_a_new_season_becomes_the_final_season():
    p = [_p("Pat Rush", "Michigan Wolverines", 130, 5)]
    line = lambda s: ("Pat Rush", "Michigan", dict(dict.fromkeys(be.btd.FS_STATS, 0.0), sacks=s))
    e = be.enrich(p, [], {"5": {be.SEASON - 1: line(2.0), be.SEASON: line(10.0)}}, SP, TEAMS)["Pat Rush|Michigan Wolverines"]
    assert (e["prod_fs_raw"], e["prod_car_raw"], e["car_seasons"]) == (80.0, 96.0, 2)
    hurt = be.enrich(p, [], {"5": {be.SEASON - 1: line(2.0)}}, SP, TEAMS)["Pat Rush|Michigan Wolverines"]
    assert hurt["prod_fs_raw"] == 16.0, "a missed season falls back to the one before"


def test_serving_never_takes_another_schools_record():
    import XGBOost as X
    players = {"Dylan Stewart|Delaware Blue Hens": {"stars": 3, "espn_id": "5296334"},
               "Max Moved|Utah Utes": {"stars": 4, "espn_id": "9"}}
    old = X.ENRICHMENT_PATH
    with tempfile.TemporaryDirectory() as d:
        X.ENRICHMENT_PATH = os.path.join(d, "e.json")
        with open(X.ENRICHMENT_PATH, "w") as fh:
            json.dump({"players": players}, fh)
        try:
            X.load_enrichment()
            assert X.enrichment_for("Dylan Stewart", "South Carolina Gamecocks", "5079709") is None
            assert X.enrichment_for("Dylan Stewart", "South Carolina Gamecocks") is None
            assert X.enrichment_for("Dylan Stewart", "Delaware Blue Hens")["stars"] == 3
            assert X.enrichment_for("Dylan Stewart", "Delaware")["stars"] == 3
            assert X.enrichment_for("Dylan Stewart", "Unknown")["stars"] == 3
            assert X.enrichment_for("Max Moved", "Michigan Wolverines", "9")["stars"] == 4
        finally:
            X.ENRICHMENT_PATH = old
            X.load_enrichment()


def test_predict_and_the_board_show_the_same_pick():
    import XGBOost as X
    from unittest import mock
    row = next(p for p in X._PROSPECT_CACHE if p["draft_class"] == 2027 and p["projected_pick"] == 6)
    me = dict(name=row["name"], team=row["team"], position=row["position"], draft_class=2027, espn_id=row["espn_id"],
              production_score=50.0, games_played=6)
    with mock.patch.object(X, "fetch_player_data", return_value=(me, "espn_live")), \
            mock.patch.object(X, "predict_draft_pick", return_value=row["model_pick"] + 0.04):
        got = X.app.test_client().post("/predict", json={"name": row["name"]}).get_json()
    assert got["projected_pick"] == 6


def test_small_schools_do_not_inherit_a_tier_and_fbs_schools_have_one():
    for t in ("Michigan Tech Huskies", "Arkansas Tech Wonder Boys", "Wisconsin Oshkosh Titans",
              "Northwestern State Demons", "Buffalo State Bengals", "Washington and Lee Generals"):
        assert tier(t) == 10, t
    for t in ("Kansas Jayhawks", "Massachusetts Minutemen", "UL Monroe Warhawks",
              "Sacramento State Hornets", "North Dakota State Bison", "Miami (OH) RedHawks"):
        assert tier(t) <= bpc.MAX_CONFERENCE_TIER, t
    assert tier("Kansas State Wildcats") == tier("Kansas Jayhawks") == 4


def test_the_builder_uses_espns_division_list_and_survives_losing_it():
    teams = [{"id": "130", "name": "Michigan Wolverines"}, {"id": "2392", "name": "Michigan Tech Huskies"}]
    many = {"130"} | {str(i) for i in range(9000, 9130)}
    assert [t["id"] for t in bpc.fbs_only(teams, many)] == ["130"]
    assert [t["id"] for t in bpc.fbs_only(teams, set())] == ["130"]


def test_the_release_check_ignores_schools_that_were_never_fbs():
    row = lambda i, team: {"espn_id": str(i), "team": team, "success_probability": float(i % 50),
                           "data_source": "espn_live"}
    good = [row(i, "Michigan Wolverines") for i in range(100)]
    bad = [row(1000 + i, "Michigan Tech Huskies") for i in range(30)]
    old = {"generated_at": "2026-12-22T00:00:00+00:00", "prospects": good + bad}
    new = {"generated_at": "2026-12-23T00:00:00+00:00", "prospects": good}
    assert mb.compare(old, new)["errors"] == []
    new["prospects"] = good[:80]
    assert mb.compare(old, new)["errors"]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok  ", name)
