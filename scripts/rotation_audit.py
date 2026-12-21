"""Run one anonymized historical cohort per worker and validate a complete audit."""
import argparse
import json
from pathlib import Path
from statistics import median

from run_room import Local, anonymous_case, historical, run

MODES = ("consensus", "single", "panel")


def trials(year=None):
    for y, offset, _, sample in historical():
        if year is not None and year != y:
            continue
        for shift in range(len(sample)):
            ordered = sample[shift:] + sample[:shift]
            yield (y, offset, shift), ordered


def evaluate(year, model):
    for key, ordered in trials(year):
        # Rebuild all per-option evidence, including positions, in displayed order.
        runs = run(anonymous_case(ordered), model)
        print(key, [r["choice"] for r in runs.values()], flush=True)
        yield {"trial": key, "runs": runs}


def summarize(rows):
    expected = dict(trials())
    total = len(expected)
    groups = total // 4
    stats = {m: {"successful": 0, "first_slot": 0, "stable_groups": 0} for m in MODES}
    votes = {m: {} for m in MODES}
    times = {"single": [], "panel": []}
    for row in rows:
        key = tuple(row["trial"])
        if key not in expected:
            raise ValueError(f"Duplicate or unexpected trial {key}")
        ordered = expected.pop(key)
        choices = {"consensus": min(range(4), key=lambda i: int(ordered[i]["consensus_rank"]))}
        for mode in times:
            result = row["runs"][mode]
            choices[mode] = result["choice"]
            times[mode].append(result["ms"])
        for mode, index in choices.items():
            if type(index) is not int or index not in range(4):
                raise ValueError("Invalid vote")
            stats[mode]["successful"] += int(ordered[index]["nfl_success"])
            stats[mode]["first_slot"] += int(index == 0)
            # Undo rotation before testing agreement on player identity.
            votes[mode].setdefault(key[:2], set()).add((index + key[2]) % 4)
    if expected:
        raise ValueError(f"Missing {len(expected)} trials")
    for mode in MODES:
        stats[mode]["stable_groups"] = sum(len(v) == 1 for v in votes[mode].values())
        if mode in times:
            stats[mode]["median_ms"] = round(median(times[mode]), 1)
    return {"groups": groups, "presentations": total, "results": stats}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--year", type=int, choices=range(2015, 2021))
    parser.add_argument("--model")
    args = parser.parse_args()
    if args.year:
        if not args.model:
            parser.error("Pass --model to generate trials")
        args.directory.mkdir(exist_ok=True)
        data = list(evaluate(args.year, Local(args.model)))
        (args.directory / f"{args.year}.json").write_text(json.dumps(data, indent=2))
    else:
        data = [row for f in sorted(args.directory.glob("20??.json")) for row in json.loads(f.read_text())]
        print(json.dumps(summarize(data), indent=2))
