import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from rotation_audit import anonymous_case, summarize, trials


class RotationTest(unittest.TestCase):
    def setUp(self):
        self.rows = [
            {"trial": key, "runs": {"single": {"choice": 0, "ms": 1},
                                    "panel": {"choice": (-key[2]) % 4, "ms": 9}}}
            for key, _ in trials()
        ]

    def test_distinguish_position_from_identity(self):
        summary = summarize(self.rows)
        self.assertEqual(summary["presentations"], 48)
        scores = summary["results"]
        self.assertEqual(scores["single"]["stable_groups"], 0)
        self.assertEqual(scores["single"]["first_slot"], 48)
        self.assertEqual(scores["panel"]["stable_groups"], 12)
        self.assertEqual(scores["panel"]["first_slot"], 12)
        self.assertEqual(scores["consensus"]["stable_groups"], 12)

    def test_no_partial_results(self):
        for invalid in [self.rows[:-1], self.rows + self.rows[:1]]:
            with self.assertRaises(ValueError):
                summarize(invalid)
        self.rows[0]["runs"]["panel"]["choice"] = -1
        with self.assertRaises(ValueError):
            summarize(self.rows)

    def test_rebuild_evidence_without_labels(self):
        for key, sample in trials():
            case = anonymous_case(sample)
            self.assertEqual(case["records"]["Rank"].split()[0], "1=" + sample[0]["consensus_rank"])
            self.assertEqual(case, anonymous_case([dict(r, nfl_success="hidden") for r in sample]))


if __name__ == "__main__":
    unittest.main()
