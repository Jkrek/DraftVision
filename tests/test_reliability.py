import json
import sys
import unittest
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts import check_candidate, monitor_board


def board(day):
    return {"generated_at": f"2026-12-{day}T00:00:00+00:00", "total": 100,
            "prospects": [dict(espn_id=str(i), success_probability=i, data_source="espn_live")
                          for i in range(100)]}


class BoardTest(unittest.TestCase):
    def setUp(self):
        self.before, self.after = board(10), board(17)

    def test_snapshot_and_cache(self):
        self.before["players"] = self.before.pop("prospects")
        self.after["prospects"].reverse()
        report = monitor_board.compare(self.before, self.after)
        self.assertFalse(report["errors"])
        self.assertEqual(report["ks"], 0)

    def test_stats_outage_without_row_loss(self):
        for row in self.after["prospects"][:11]:
            row["data_source"] = "roster_hint"
        self.assertTrue(monitor_board.compare(self.before, self.after)["errors"])

    def test_exact_limit_is_allowed(self):
        for row in self.after["prospects"][:10]:
            row.update(success_probability=99, data_source="roster_hint")
        report = monitor_board.compare(self.before, self.after)
        self.assertEqual(report["ks"], .10)
        self.assertFalse(report["errors"])

    def test_flat_predictions(self):
        for row in self.after["prospects"]:
            row["success_probability"] = 50
        report = monitor_board.compare(self.before, self.after)
        self.assertEqual(report["ks"], .5)
        self.assertTrue(report["errors"])

    def test_shrinkage_and_stale_cache(self):
        self.assertTrue(monitor_board.compare(self.before, self.before)["errors"])
        self.after["prospects"] = self.after["prospects"][:89]
        self.after["total"] = 89
        self.assertIn("More than 10% of rows lost", monitor_board.compare(self.before, self.after)["errors"])

    def test_invalid_values(self):
        for score in [True, float("nan"), -1, 101, None]:
            self.after["prospects"][0]["success_probability"] = score
            with self.assertRaises(ValueError):
                monitor_board.profile(self.after)
        for key in [1, "1", None, ""]:
            self.after["prospects"][0].update(espn_id=key, success_probability=20)
            with self.assertRaises(ValueError):
                monitor_board.profile(self.after)


class CandidateTest(unittest.TestCase):
    def setUp(self):
        self.ref = json.loads((ROOT / "models/metadata.json").read_text())
        self.candidate = deepcopy(self.ref)

    def test_unchanged(self):
        digest = check_candidate.holdout_digest(ROOT / "training_data/combine_outcomes.csv")
        self.assertEqual(digest, check_candidate.HOLDOUT_SHA)
        self.assertFalse(check_candidate.compare(self.ref, self.candidate)["errors"])

    def test_regression(self):
        for key, value in [("auc", .80), ("brier", .14)]:
            trial = deepcopy(self.ref)
            trial["serve_gate"]["ensemble"][key] = value
            self.assertTrue(check_candidate.compare(self.ref, trial)["errors"])

    def test_missing_head_and_invalid_metrics(self):
        self.candidate["serve_pick"] = False
        self.assertTrue(check_candidate.compare(self.ref, self.candidate)["errors"])
        self.candidate["serve_gate"]["ensemble"]["auc"] = float("nan")
        with self.assertRaises(ValueError):
            check_candidate.compare(self.ref, self.candidate)


if __name__ == "__main__":
    unittest.main()
