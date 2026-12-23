"""Compare the proposed board with the last released cache before publication."""
import argparse
from collections import Counter
from datetime import datetime
import json
from pathlib import Path
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from dv_tiers import classify_college_tier


def profile(board):
    rows = board["prospects"] if "prospects" in board else board["players"]
    if not rows or board.get("total", len(rows)) != len(rows):
        raise ValueError("Board empty or total does not match row count")
    stamp = datetime.fromisoformat(board["generated_at"])
    if stamp.tzinfo is None:
        raise ValueError("Timestamp must include a time zone")
    scores, ids = Counter(), set()
    live = 0
    for row in rows:
        key = row["espn_id"]
        if type(key) not in (int, str) or not str(key).isdigit() or str(key) in ids:
            raise ValueError("Missing or duplicate ESPN ID")
        ids.add(str(key))
        score = row["success_probability"]
        if type(score) not in (float, int) or not math.isfinite(score) or not 0 <= score <= 100:
            raise ValueError("Invalid starter probability")
        scores[score] += 1
        live += row["data_source"] == "espn_live"
    return stamp, scores, live


def on_board_schools(board):
    """The board without schools the tier table now leaves off, so taking a
    school off on purpose does not read as losing its players."""
    rows = [p for p in board.get("prospects", []) if classify_college_tier(p.get("team")) <= 8]
    return dict(board, prospects=rows, total=len(rows)) if rows else board


def compare(previous, proposed):
    previous = on_board_schools(previous)
    old_time, old, old_live = profile(previous)
    new_time, new, new_live = profile(proposed)
    n, m = sum(old.values()), sum(new.values())
    left = right = 0
    max_gap = 0
    for score in sorted(old.keys() | new.keys()):
        left += old[score]
        right += new[score]
        max_gap = max(max_gap, abs(left * m - right * n))
    ks = max_gap / (n * m)
    errors = []
    if new_time <= old_time:
        errors.append("Generation timestamp did not advance")
    if m < 0.90 * n:
        errors.append("More than 10% of rows lost")
    if not new_live or new_live < 0.90 * old_live:
        errors.append("Live-stat coverage disappeared or fell by more than 10%")
    if ks > 0.10:
        errors.append("Starter probability CDF shifted by more than 10 percentage points")
    return dict(previous=old_time.isoformat(), proposed=new_time.isoformat(),
                rows=[n, m], live_rows=[old_live, new_live], ks=round(ks, 6), errors=errors)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("previous", type=Path)
    parser.add_argument("proposed", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    try:
        report = compare(json.loads(args.previous.read_text()), json.loads(args.proposed.read_text()))
    except (KeyError, TypeError, ValueError, OSError, AttributeError) as exc:
        report = {"errors": [f"Invalid board input ({type(exc).__name__})"]}
        print(str(exc))
    payload = json.dumps(report, indent=2)
    print(payload)
    if args.out:
        args.out.write_text(payload + "\n")
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write("### Weekly board quality\n\n```json\n" + payload + "\n```\n")
    return int(bool(report["errors"]))


if __name__ == "__main__":
    raise SystemExit(main())
