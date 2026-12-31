"""dv_population: ordinary players are not prospects, and better is never worse."""
import json
import os
import sys
import unittest

import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)
import dv_board  # noqa: E402
import dv_field  # noqa: E402
import dv_population as dp  # noqa: E402


def row(**kw):
    base = {k: np.nan for k in dp.FROM_ROW + ["consensus_logrank"]}
    base.update({k: 0.0 for k in dp.FROM_ROW if k.startswith("position_")}, position_ol=1.0, conference_tier=5.0, sp_rating=0.0)
    return pd.DataFrame([dict(base, **kw)])


def chance(raw=0.4, pick=280, year=3, **kw):
    return float(dp.chance(row(**kw), [raw], [pick], [year])[0])


class Population(unittest.TestCase):
    def test_an_unknown_lineman_is_a_long_shot(self):
        self.assertLess(chance(), 0.02)

    def test_a_scouting_rank_makes_him_a_prospect(self):
        first, last = chance(raw=0.9, consensus_logrank=0.0), chance(raw=0.9, consensus_logrank=np.log(75))
        self.assertGreater(first, 0.85)
        self.assertGreater(first, last)
        self.assertGreater(last, chance(raw=0.9))

    def test_better_inputs_never_lower_it(self):
        for key, values in {"rec_rating": np.linspace(.7, 1, 15), "prod_fs_z": np.linspace(-2, 4, 15),
                            "sp_rating": np.linspace(-20, 30, 15)}.items():
            got = [chance(**{key: v}) for v in values]
            self.assertTrue(all(b >= a - 1e-9 for a, b in zip(got, got[1:])), key)
        for vals in ([chance(raw=r) for r in np.linspace(.05, .98, 20)],
                     [chance(pick=p) for p in np.linspace(300, 1, 20)],
                     [chance(raw=r, consensus_logrank=2.0) for r in np.linspace(.05, .98, 20)]):
            self.assertTrue(all(b >= a - 1e-9 for a, b in zip(vals, vals[1:])))

    def test_picks_for_players_nobody_lists(self):
        slot = lambda raw, soon=True, **kw: dp.draft_slot(row(**kw), [raw], [280.0], [4], [soon])[0]
        deep, good = slot(0.1), slot(0.97, rec_rating=0.99, prod_fs_z=3.0, sp_rating=28.0, conference_tier=1.0)
        self.assertGreater(deep[0], 280)
        self.assertLess(good[0], deep[0])
        self.assertLessEqual(good[1], good[0])
        self.assertGreaterEqual(good[2], good[0])
        self.assertEqual(slot(0.9, consensus_logrank=1.0), (280.0, None, None, None))  # the pick model's own answer

    def test_pick_order_beats_the_old_one_in_every_season(self):
        with open(dp.META_PATH) as fh:
            for head in json.load(fh)["picks"].values():
                self.assertTrue(all(s["after"] > s["before"] for s in head["seasons"]))

    def test_ranges_are_in_real_picks(self):
        self.assertEqual(dv_board.pick_bounds({"lo": 35.8, "hi": 132.2}, 60), (35, 133))
        self.assertEqual(dv_board.pick_bounds({"lo": 80, "hi": 300}, 65), (65, 300))
        self.assertIsNone(dv_board.pick_bounds(None, 5))

    def test_an_unlisted_player_is_told_what_that_costs_him(self):
        import XGBOost as X
        unlisted = next(p for p in X._PROSPECT_CACHE if p["draft_class"] == 2027 and p["success_probability"] < 1)
        listed = next(p for p in X._PROSPECT_CACHE if p["name"] == "Arch Manning")
        why = lambda p: {f["feature"]: f["contribution"] for f in X.per_player_top_factors(
            {k: p.get(k) for k in ("name", "team", "position", "espn_id", "class_year", "conference_tier")})}
        self.assertLess(why(unlisted)["Not on a Scouting List"], -1)
        self.assertNotIn("Not on a Scouting List", why(listed))

    def test_year_in_school(self):
        self.assertEqual(dp.year_in_school(2026, 2025, "FR"), 2)   # redshirt freshman
        self.assertEqual(dp.year_in_school(2026, None, "SR"), 4)
        self.assertEqual(dp.year_in_school(2026, 2018, "SR"), 5)
        self.assertTrue(np.isnan(dp.year_in_school(2026, None, "")))

    def test_measured_totals_match_what_happened(self):
        with open(dp.META_PATH) as fh:
            m = json.load(fh)
        self.assertLess(abs(m["after"]["expected"] / m["after"]["made_it"] - 1), 0.1)
        self.assertLess(m["after"]["logloss"], m["before"]["logloss"])

    def test_history_starts_with_the_first_board_on_this_scale(self):
        self.assertEqual(dv_field.comparable(["x/board_2026-12-29.json", f"x/board_{dp.FIRST_BOARD}.json"]),
                         [f"x/board_{dp.FIRST_BOARD}.json"])

    def test_grades_are_shares_of_the_board(self):
        cuts = dict(dv_board.grade_cutoffs([{"success_probability": i / 10} for i in range(1000)]))
        self.assertAlmostEqual(cuts["A+"], 97.9)
        self.assertAlmostEqual(cuts["C-"], 9.9)


if __name__ == "__main__":
    unittest.main()
