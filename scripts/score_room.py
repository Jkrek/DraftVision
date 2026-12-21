"""Report paired outcomes and presentation-order checks without rerunning inference."""
import json
import sys
from collections import Counter
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]


def score(rows):
    return {mode: sum(row["outcomes"][row["choices"][mode]] for row in rows)
            for mode in ("consensus","single","panel")}


def sensitivity(examples, trials):
    details = {}
    for key, room in examples.items():
        names = room["case"]["options"]
        rows = trials[key]
        if len(rows) != len(names):
            raise ValueError("Incomplete rotations")
        for i, row in enumerate(rows):
            if row["order"] != names[i:] + names[:i]:
                raise ValueError("Mismatched player set or display order")
            for mode in ("single", "panel"):
                run = row[mode]
                if run["player"] != row["order"][run["choice"]]:
                    raise ValueError("Player does not match vote")
        details[key] = {m:dict(Counter(r[m]["player"] for r in rows)) for m in ("single","panel")}
    return details


if __name__ == "__main__":
    results = json.loads((ROOT / "docs/room_eval.json").read_text())
    print("Successful selections", score(results))
    for mode in ("single","panel"):
        print(mode, "median ms", median(r["runs"][mode]["ms"] for r in results),
              "first option", sum(r["choices"][mode] == 0 for r in results))
    snapshots = ROOT / "models/room_examples.json"
    rooms = json.loads(snapshots.read_text())
    trials = json.loads((ROOT / "docs/room_order.json").read_text())
    summary = sensitivity(rooms, trials)
    print(json.dumps(summary, indent=2))
    if "--update" in sys.argv:
        for key, room in rooms.items():
            room["order_check"] = summary[key]
        snapshots.write_text(json.dumps(rooms, indent=2) + "\n")
