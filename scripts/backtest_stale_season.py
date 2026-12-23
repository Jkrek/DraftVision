#!/usr/bin/env python3
"""How much accuracy is lost when the model reads a stat line one season old?

The models learned each player's final college season (draft year - 1). Until
2026-12-23 the board fed them the season before that. This trains the usual
frozen split (2000-2017, calibrated on 2018) and scores the held-out 2019-2020
drafts twice: with final-season stats and team rating, and with the same inputs
as they stood a year earlier. Nothing is saved; it needs CFBD_API_KEY.

Run: python scripts/backtest_stale_season.py
"""
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.dirname(HERE), HERE]

import build_training_data as btd  # noqa: E402
import train_models as tm  # noqa: E402

INPUTS = ["fs_" + k for k in tm.FS_STATS] + ["car_" + k for k in tm.FS_STATS] + ["car_seasons", "sp_rating"]


def inputs_as_of(rows, csv, back):
    """rows with production and SP+ as they stood `back` seasons early."""
    by_name, by_pid = btd.load_stats(seasons=range(2010, 2020))
    sp = btd.load_sp()
    out = rows.copy()
    for i in rows.index:
        r = csv.loc[i]
        year = int(r["draft_year"]) - back
        st = btd.stats_for(by_name, by_pid, r["name"], r["college"], year)
        st["sp_rating"] = btd.sp_for(sp, r["college"], year)
        for c in INPUTS:
            out.loc[i, c] = st[c]
    return tm.add_composites(out)


def score(test, success, grade, pick):
    X = test[tm.SUCCESS_FEATURES]
    p = tm.ensemble_success_probs(success, X, calibrated=True)
    y = np.exp(tm._pick_target(test))
    ok = np.isfinite(y)
    cls = tm.classifier_expected_pick(tm.ensemble_grade_probs(grade, X, calibrated=False)[ok])
    served = np.exp(0.5 * (np.log(tm.ensemble_pick_preds(pick, X[ok])) + np.log(cls)))
    return p, tm.binary_metrics(test.nfl_success.to_numpy(), p), tm.pick_metrics(y[ok], served)


def main():
    np.random.seed(tm.SEED)
    csv = pd.read_csv(tm.TRAINING_DATA_PATH)
    raw = tm.load_raw_rows()  # same order as the csv
    assert list(raw["name"]) == list(csv["name"].fillna("").astype(str))
    stats = tm.stats_from_ref(raw, tm.EVAL_REF_YEARS)
    z = tm.apply_z(raw, stats)
    train = pd.concat([z[z.draft_year.isin(tm.EVAL_TRAIN_YEARS)], tm.seed_rows()], ignore_index=True)
    cal = z[z.draft_year.isin(tm.CAL_YEARS)].reset_index(drop=True)
    success = tm.fit_success_members(train)
    success["calibrator"] = tm.fit_success_calibrator(success, cal, tm.CAL_YEARS)
    grade, pick = tm.fit_grade_members(train), tm.fit_pick_members(train)

    held = raw[raw.draft_year.isin(tm.TEST_YEARS)]
    y = held.nfl_success.to_numpy()
    results = {}
    for label, rows in (("as trained", held), ("rebuilt, final season", inputs_as_of(held, csv, 0)),
                        ("rebuilt, a season old", inputs_as_of(held, csv, 1))):
        t = tm.apply_z(rows, stats)
        p, s, k = score(t, success, grade, pick)
        results[label] = p
        print(f"{label:<24} AUC {s['auc']:.4f}  Brier {s['brier']:.4f}  logloss {s['log_loss']:.4f}  "
              f"pick rho {k['spearman_all']:.4f}  MAE {k['mae_picks_drafted']}  "
              f"production known {t.prod_car_z.notna().mean():.0%}  SP+ known {t.sp_rating.notna().mean():.0%}")

    from sklearn.metrics import roc_auc_score
    new, old = results["rebuilt, final season"], results["rebuilt, a season old"]
    rng, diff = np.random.default_rng(0), []
    for _ in range(4000):
        b = rng.integers(0, len(y), len(y))
        if 0 < y[b].sum() < len(b):
            diff.append(roc_auc_score(y[b], new[b]) - roc_auc_score(y[b], old[b]))
    lo, hi = np.percentile(diff, [2.5, 97.5])
    print(f"final season minus a season old: AUC {roc_auc_score(y, new) - roc_auc_score(y, old):+.4f} "
          f"(95% {lo:+.4f} to {hi:+.4f}), {len(y)} players")


if __name__ == "__main__":
    main()
