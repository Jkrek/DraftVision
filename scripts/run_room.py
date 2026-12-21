"""Generate exact scenario replays and run a separate historical comparison."""
import argparse
import csv
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dv_council import Local, deliberate, fingerprint
from dv_room import ARCHIVE, ROOT, make_case, scenario


def run(case, model):
    return {mode: deliberate(case, model, mode == "panel") for mode in ("single", "panel")}


def anonymous_case(sample):
    def feature(field):
        return " ".join(f"{i+1}={r[field] or 'NA'}" for i, r in enumerate(sample))
    return dict(chair="General manager", goal="select the most likely NFL starter. Lower consensus rank is better.",
                brief="Anonymous prospects. Position " + feature("position"),
                roles={"Board scout": "Rank", "Athletic scout": "Speed", "Production scout": "Production"},
                records={"Rank": feature("consensus_rank"), "Speed": feature("combine_speed_score"),
                         "Production": feature("production_score")},
                options=[f"Prospect {i+1}" for i in range(4)])


def historical():
    # Two disjoint groups per year. No names, post-draft statistics or outcomes in the prompt.
    with (ROOT / "training_data/combine_outcomes.csv").open() as f:
        rows = list(csv.DictReader(f))
    rng = random.Random(42)
    for year in range(2015, 2021):
        group = [r for r in rows if r["draft_year"] == str(year) and r["consensus_rank"]
                 and 1 <= int(r["consensus_rank"]) <= 32 and r["nfl_success"] in ("0", "1")]
        group.sort(key=lambda r: int(r["consensus_rank"]))
        for offset in [0, 12]:
            sample = group[offset:offset + 4]
            if len(sample) != 4:
                raise ValueError("Incomplete draft sample")
            rng.shuffle(sample)
            case = anonymous_case(sample)
            yield year, offset, case, sample


def evaluate(model):
    results = []
    for year, offset, case, sample in historical():
        modes = run(case, model)
        baseline = min(range(4), key=lambda i: int(sample[i]["consensus_rank"]))
        choices = {"consensus": baseline, **{k: v["choice"] for k, v in modes.items()}}
        results.append(dict(year=year, offset=offset, choices=choices, evidence=case, runs=modes,
                            outcomes=[int(r["nfl_success"]) for r in sample]))
        print(year, offset, choices, flush=True)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("--case", action="append", help="TEAM:PICK, e.g. NO:7")
    parser.add_argument("--evaluate", action="store_true")
    args = parser.parse_args()
    model = Local(args.model)
    examples = json.loads(ARCHIVE.read_text()) if ARCHIVE.exists() else {}
    for example in args.case or []:
        team, pick = example.split(":")
        case = make_case(scenario(team, int(pick)))
        key = fingerprint(case)
        examples[key] = run(case, model)
        ARCHIVE.write_text(json.dumps(examples, indent=2) + "\n")
        print(example, key, examples[key]["panel"]["ms"], flush=True)
    if args.evaluate:
        path = ROOT / "docs" / "room_eval.json"
        path.write_text(json.dumps(evaluate(model), indent=2) + "\n")
