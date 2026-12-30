#!/usr/bin/env python3
"""What does the model add to the scouts' ranking?

Trains the usual frozen split (2000-2017) four ways and scores the held-out
2019-2020 drafts: with everything, with only the consensus rank and position,
and with everything except the scouts. The rank by itself needs no model. Each
score is AUC: given one future success and one bust, how often the success is
ranked higher. `edge` is the full model minus that row with a bootstrap 95%
range over players.

Writes public/data/model_vs_scouts.json, which the Track record page draws.
Run after train_models.py: python scripts/model_vs_scouts.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path[:0] = [ROOT, HERE]
os.chdir(ROOT)

import train_models as tm  # noqa: E402

OUT = "public/data/model_vs_scouts.json"
SCOUTS = ["consensus_logrank", "allstar_invite"]
UNRANKED = np.log(400)  # the boards passed on him


def main():
    np.random.seed(tm.SEED)
    raw = tm.load_raw_rows()
    z = tm.apply_z(raw, tm.stats_from_ref(raw, tm.EVAL_REF_YEARS))
    train = pd.concat([z[z.draft_year.isin(tm.EVAL_TRAIN_YEARS)], tm.seed_rows()], ignore_index=True)
    test = z[z.draft_year.isin(tm.TEST_YEARS)].reset_index(drop=True)
    y = test.nfl_success.to_numpy()

    def scored(keep):
        blank = lambda d: d.assign(**{c: np.nan for c in tm.SUCCESS_FEATURES if c not in keep})
        m = tm.fit_success_members(blank(train))
        X = blank(test)[tm.SUCCESS_FEATURES]
        return np.mean([m["xgb"].predict_proba(X)[:, 1], m["cb"].predict_proba(X)[:, 1]], axis=0)

    position = [c for c in tm.SUCCESS_FEATURES if c.startswith("position_")]
    runs = [
        ("full", scored(tm.SUCCESS_FEATURES)),
        ("scouts_and_position", scored(["consensus_logrank", *position])),
        ("scouts_alone", -test.consensus_logrank.fillna(UNRANKED).to_numpy()),
        ("no_scouts", scored([c for c in tm.SUCCESS_FEATURES if c not in SCOUTS])),
    ]
    full = runs[0][1]
    rng = np.random.default_rng(0)
    draws = [b for b in rng.integers(0, len(y), (4000, len(y))) if 0 < y[b].sum() < len(b)]
    rows = []
    for key, p in runs:
        diff = [roc_auc_score(y[b], full[b]) - roc_auc_score(y[b], p[b]) for b in draws]
        rows.append({"key": key, "auc": round(float(roc_auc_score(y, p)), 4),
                     "edge": round(float(roc_auc_score(y, full) - roc_auc_score(y, p)), 4),
                     "edge_range": [round(float(v), 4) for v in np.percentile(diff, [2.5, 97.5])]})
        print(rows[-1])
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({"players": int(len(y)), "successes": int(y.sum()), "drafts": sorted(tm.TEST_YEARS), "rows": rows}, fh, indent=1)
        fh.write("\n")


if __name__ == "__main__":
    main()
