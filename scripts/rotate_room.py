"""Does the chair select the same prospect when only presentation order changes?"""
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dv_room import ROOT, make_case, archive_examples
from dv_council import Local, deliberate


def rotate(room, n):
    candidates = room["players"]
    return make_case(dict(room, players=candidates[n:] + candidates[:n]))


if __name__ == "__main__":
    policy = Local(sys.argv[1])
    out = {}
    for key, room in archive_examples().items():
        trials = []
        for step in range(4):
            case = rotate(room, step)
            trial = dict(order=case["options"])
            for mode in ("single", "panel"):
                run = deliberate(case, policy, mode == "panel")
                trial[mode] = dict(run, player=case["options"][run["choice"]])
            trials.append(trial)
            print(key, step, trial["panel"]["player"], flush=True)
        out[key] = trials
    (ROOT / "docs/room_order.json").write_text(json.dumps(out, indent=2) + "\n")
