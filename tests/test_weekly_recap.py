"""Regression tests for the weekly recap's draft-board comparison."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.generate_weekly_recap import biggest_disagreement, build_recap


def snapshot(*players):
    return [("board_2026-12-08.json", {"players": list(players)})]


class WeeklyRecapTests(unittest.TestCase):
    def test_barkate_uses_same_class_projected_pick_not_grade_rank(self):
        name = "Cooper Barkate"
        team = "Miami Hurricanes"
        board = {"2027": [f"Other {i}|Team" for i in range(64)] + [f"{name}|{team}"]}
        snaps = snapshot(
            {"name": name, "team": team, "draft_class": 2027, "rank": 7570,
             "projected_pick": 111},
            {"name": name, "team": team, "draft_class": 2028, "rank": 9000,
             "projected_pick": 250},
        )
        result = biggest_disagreement(board, snaps)
        self.assertEqual((result["owner_rank"], result["model_pick"], result["gap"]),
                         (65, 111, 46))

        recap = build_recap("2026-12-08", {"risers": [{"name": name}]}, snaps, board)
        self.assertIn("owner board **#65** vs model projected pick **#111**", recap)
        self.assertIn("a 46-spot gap", recap)
        self.assertNotIn("#7570", recap)

    def test_excludes_wrong_class_and_unavailable_picks(self):
        board = {"2027": ["Wrong class|Team", "Missing pick|Team", "Invalid pick|Team",
                          "Wrong team|Team"]}
        snaps = snapshot(
            {"name": "Wrong class", "team": "Team", "draft_class": 2028,
             "projected_pick": 200},
            {"name": "Missing pick", "team": "Team", "draft_class": 2027, "rank": 7000},
            {"name": "Invalid pick", "team": "Team", "draft_class": 2027,
             "projected_pick": True},
            {"name": "Wrong team", "team": "Other team", "draft_class": 2027,
             "projected_pick": 100},
        )
        self.assertIsNone(biggest_disagreement(board, snaps))
        recap = build_recap("2026-12-08", {"risers": [{"name": "Riser"}]}, snaps, board)
        self.assertIn("No same-class projected picks matched", recap)

    def test_selects_largest_absolute_gap_in_either_direction(self):
        board = {"2027": ["Later pick|Team", "Missing|Team", "Earlier pick|Team"]}
        snaps = snapshot(
            {"name": "Later pick", "team": "Team", "draft_class": 2027,
             "projected_pick": 2},
            {"name": "Earlier pick", "team": "Team", "draft_class": 2027,
             "projected_pick": 1},
        )
        result = biggest_disagreement(board, snaps)
        self.assertEqual((result["name"], result["owner_rank"], result["gap"]),
                         ("Earlier pick", 3, -2))


if __name__ == "__main__":
    unittest.main()
