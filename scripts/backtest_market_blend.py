#!/usr/bin/env python3
"""How much say should Kalshi's prices get on the board?

Scores the market, the model and blends of the two on what happened in a past
draft. Lower Brier score is better. The inputs are saved, so this runs offline:

  python scripts/backtest_market_blend.py
  python scripts/backtest_market_blend.py models/experiments/market_blend_2026.json

One draft is thin evidence. After the 2027 draft, save its rows in the same
shape, run this on both years, and revisit WEIGHT_EARLY / WEIGHT_LATE in
dv_board.py.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from dv_board import P_CEIL, P_FLOOR, blend_top_n, market_weight, model_top_n  # noqa: E402

DEFAULT = os.path.join(ROOT, "models/experiments/market_blend_2026.json")
CURVES = os.path.join(ROOT, "models/topn_calibration.json")
WEIGHTS = (0.0, 0.25, 0.5, 0.75, 0.9, 1.0)


def brier(rows, curves, w):
    total = 0.0
    for r in rows:
        c = curves[str(r["n"])]
        p = blend_top_n(model_top_n((c["a"], c["b"]), r["model_rank"]), r["market"], w)
        total += (min(max(p, P_FLOOR), P_CEIL) - r["went_in_top_n"]) ** 2
    return total / len(rows)


def main(path=DEFAULT):
    with open(path) as fh:
        data = json.load(fh)
    with open(CURVES) as fh:
        curves = json.load(fh)["curves"]
    groups = {}
    for r in data["rows"]:
        groups.setdefault((r["days_out"], r["n"]), []).append(r)
    print(f"{data['draft_year']} draft, Brier score by the market's share of the blend")
    print("days out  top N  players  " + "  ".join(f"{int(w * 100):>4}%" for w in WEIGHTS) + "   board uses")
    for (days, n), rows in sorted(groups.items()):
        w = market_weight(days)
        print(f"{days:>8}  {n:>5}  {len(rows):>7}  "
              + "  ".join(f"{brier(rows, curves, x):.3f}" for x in WEIGHTS)
              + f"   {int(w * 100)}% = {brier(rows, curves, w):.3f}")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:2]))
