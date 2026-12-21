"""Offline tests for the decision boundary, board integrations and snapshot invalidation."""
import sys
import json
from pathlib import Path
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from flask import Flask
import dv_ratelimit
import dv_room
from dv_council import deliberate, fingerprint, replay
from scripts.run_room import historical


class Stub:
    tokens = 0
    def choose(self, role, goal, evidence, options):
        self.tokens += 1
        return len(options) - 1


class RoomTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app = Flask(__name__)
        dv_room.install(app)
        cls.client = app.test_client()

    def test_endpoint(self):
        for team, pick in [("CIN", 12), ("NO", 7), ("LA", 32), ("KC", 1)]:
            response = self.client.get(f"/api/draft-room?team={team}&pick={pick}")
            self.assertEqual(response.status_code, 200)
            r = response.get_json()
            self.assertEqual(len({p["player_id"] for p in r["players"]}), 4)
            self.assertTrue(all(p["data_source"] == "espn_live" and p["projected_pick"] >= pick
                                for p in r["players"]))
            self.assertEqual(r["players"][r["baseline"]]["success_probability"],
                             max(p["success_probability"] for p in r["players"]))
        self.assertEqual(len(self.client.get("/api/draft-room/teams").json["teams"]), 32)
        self.assertEqual(dv_ratelimit.bucket_for("GET", "/api/draft-room"), "tools")

    def test_reject(self):
        for query in ("team=ZZ", "pick=0", "pick=33", "pick=1.2", "pick=text", "team=KC&snapshot=1"):
            self.assertEqual(self.client.get("/api/draft-room?" + query).status_code, 400)

    def test_replays(self):
        for team, pick in [("NO", 7), ("CIN", 12)]:
            r = self.client.get(f"/api/draft-room?snapshot=1&team={team}&pick={pick}").json
            self.assertTrue(r["snapshot"])
            self.assertEqual(r["case"]["options"], [p["name"] for p in r["players"]])
            self.assertEqual(fingerprint(r["case"])[:12],r["case_id"])
            self.assertEqual(len(r["analysis"]["panel"]["trace"]),6)
            self.assertEqual(replay(r["case"],dv_room.archive()),r["analysis"])
            r["case"]["brief"] += " changed"
            self.assertEqual(replay(r["case"],dv_room.archive()), {})

    def test_challenge_and_bound(self):
        case = dv_room.make_case(dv_room.scenario("NO", 7))
        record = deliberate(case, Stub(), True)
        self.assertEqual(record["tokens"], 10)
        self.assertEqual(record["trace"][-2]["challenge"], 3)
        self.assertEqual(record["trace"][0]["sources"], ["Production", "Athletics"])

    def test_order_audit(self):
        from scripts.score_room import sensitivity
        path = dv_room.ROOT / "docs/room_order.json"
        examples = dv_room.archive_examples()
        stats = sensitivity(examples, json.loads(path.read_text()))
        for key, values in stats.items():
            self.assertEqual(values, examples[key]["order_check"])
            self.assertEqual(sum(values["panel"].values()), 4)

    def test_historical_prompt(self):
        for _, _, case, group in historical():
            for p in group:
                self.assertNotIn(p["name"], str(case))
            self.assertEqual(set(case["records"]), {"Rank","Production","Speed"})
            self.assertNotIn("career_av", str(case))

    def test_saved_outcomes(self):
        saved = json.loads((dv_room.ROOT / "docs/room_eval.json").read_text())
        self.assertEqual(len(saved), 12)
        for result, (year, offset, case, group) in zip(saved, historical()):
            self.assertEqual(result["evidence"], case)
            self.assertEqual((result["year"], result["offset"]), (year, offset))
            self.assertEqual(result["outcomes"], [int(r["nfl_success"]) for r in group])
            self.assertEqual(result["choices"]["consensus"],
                             min(range(4), key=lambda i: int(group[i]["consensus_rank"])))
            for mode in ("single", "panel"):
                self.assertEqual(result["choices"][mode], result["runs"][mode]["trace"][-1]["vote"])

    def test_insufficient_evidence(self):
        with patch.object(dv_room.dv_tools, "query_board", return_value={"players": []}):
            with patch.dict(dv_room.dv_tools.TOOLS["query_board"], {"fn":dv_room.dv_tools.query_board}):
                self.assertEqual(self.client.get("/api/draft-room").status_code,400)


if __name__ == "__main__":
    unittest.main()
