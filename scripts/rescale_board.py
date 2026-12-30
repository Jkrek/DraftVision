#!/usr/bin/env python3
"""One-off, 2026-12-30: put a board from before dv_population on its scale,
chances and picks, without asking ESPN about 15,000 players again.

Every input the new step needs is already stored: the success models' raw
answer (by undoing the old correction), the raw pick, the enrichment file and
the scouts' list. Later boards get it from /predict and never need this.

Run: git show 80aa56a:training_data/prospect_cache.json > old.json
     python scripts/rescale_board.py old.json && python scripts/postprocess_board.py
"""
import json
import math
import os
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
sys.path.insert(0, ROOT)

import joblib
import numpy as np
import pandas as pd

import dv_population as dp
from build_prospect_cache import _snapshot_date_from_iso
from dv_features import _composite_group, composite_z, position_flags
from dv_tiers import _normalize_team

BOARD, SEASON = "training_data/prospect_cache.json", 2026


def positive(v):
    return float(v) if v else float("nan")


def main():
    with open(sys.argv[1]) as fh:
        board = json.load(fh)
    if _snapshot_date_from_iso(board["generated_at"]) >= dp.FIRST_BOARD:
        raise SystemExit("this board is already on the new scale")
    with open("training_data/enrichment.json") as fh:
        extra = json.load(fh)["players"]
    with open("training_data/big_boards.json") as fh:
        lists = json.load(fh)
    rank = {}
    for names in lists.values():
        for i, entry in enumerate(names):
            name, _, team = entry.partition("|")
            rank.setdefault((name.lower().strip(), _normalize_team(team)), math.log(i + 1))
    rows, years = [], []
    for p in board["prospects"]:
        e, group = extra.get(f"{p['name']}|{p['team']}") or {}, _composite_group(p["position"].upper())
        if e.get("espn_id") and p.get("espn_id") and str(e["espn_id"]) != str(p["espn_id"]):
            e = {}  # a namesake on the same team
        years_in = SEASON + 1 - e["recruit_year"] if e.get("recruit_year") else 0
        rows.append({
            "consensus_logrank": rank.get((p["name"].lower().strip(), _normalize_team(p["team"])), float("nan")),
            "rec_rating": positive(e.get("rating")), "rec_stars": positive(e.get("stars")),
            "prod_fs_z": composite_z(group, "fs", e.get("prod_fs_raw")), "prod_car_z": composite_z(group, "car", e.get("prod_car_raw")),
            "car_seasons": positive(e.get("car_seasons")), "sp_rating": e.get("sp_plus"), "conference_tier": p["conference_tier"],
            "early_declare": float(years_in == 3) if years_in >= 3 else float("nan"), **position_flags(p["position"])})
        years.append(dp.year_in_school(SEASON, e.get("recruit_year"), p.get("class_year")))
    old = joblib.load("success_calibrated_model.pkl")["model"]
    shown = np.array([p["success_probability"] for p in board["prospects"]]) / 100
    raw = 1 / (1 + np.exp(-(dp.logit(np.clip(shown, 5e-4, 1 - 5e-4)) - old.intercept_[0]) / old.coef_[0][0]))
    X, picks = pd.DataFrame(rows).astype(float), [p["model_pick"] or 300 for p in board["prospects"]]
    new = dp.chance(X, raw, picks, years)
    slots = dp.draft_slot(X, raw, picks, years, [(p.get("draft_class") or 0) <= SEASON + 1 for p in board["prospects"]])
    for p, chance, (pick, low, high, drafted) in zip(board["prospects"], new, slots):
        p["success_probability"] = round(float(chance) * 100, 2)
        if drafted is not None:
            p["model_pick"] = round(pick, 1)
            p["pick_range_raw"] = {"lo": round(low, 2), "hi": round(high, 2)}
    board["prospects"].sort(key=lambda p: -p["success_probability"])
    board["generated_at"] = datetime.now(timezone.utc).isoformat()
    with open(BOARD, "w") as fh:
        json.dump(board, fh, separators=(",", ":"))
    print(f"{len(new)} players, expected successes {shown.sum():.0f} -> {new.sum():.0f}")


if __name__ == "__main__":
    main()
