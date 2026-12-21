"""Retain the exact underlying input data alongside the replay across weekly refreshes."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dv_room import ROOT, archive_examples, report

if __name__ == "__main__":
    frozen = archive_examples()
    for key in sys.argv[1:]:
        team, pick = key.split(":")
        item = report(team, int(pick))
        if not item["analysis"]:
            raise ValueError("Run scripts/run_room.py for this board and scenario first.")
        frozen[key] = item
    (ROOT / "models/room_examples.json").write_text(json.dumps(frozen, indent=2) + "\n")
