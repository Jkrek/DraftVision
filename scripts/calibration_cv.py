#!/usr/bin/env python3
"""Do the success percentages mean what they say, and which correction is best?

Every draft class T gets a raw prediction from members trained only on classes
before T. Each correction is then fitted on classes before the test year and
scored on the test year, so nothing is ever graded on data it has seen.

  last1   Platt on the one class before (what train_models.py has shipped)
  last5   Platt on the five classes before
  all     Platt on every earlier out-of-fold class
  beta    beta calibration on every earlier class (can bend the middle)
  iso     isotonic on every earlier class

Writes models/experiments/calibration_cv.json.
"""
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [REPO, os.path.join(REPO, "scripts")]

import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression

import train_models as tm

FIRST_OOF, FIRST_TEST, LAST = 2006, 2012, 2021
OUT = os.path.join(REPO, "models", "experiments", "calibration_cv.json")


def logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def oof_raw():
    raw, seeds, rows = tm.load_raw_rows(), tm.seed_rows(), []
    for year in range(FIRST_OOF, LAST + 1):
        before = set(range(2000, year))
        df = tm.apply_z(raw, tm.stats_from_ref(raw, before))
        members = tm.fit_success_members(pd.concat([df[df.draft_year.isin(before)], seeds], ignore_index=True))
        test = df[df.draft_year == year]
        rows.append(pd.DataFrame({
            "year": year, "name": test.name.values, "y": test.nfl_success.values, "drafted": test.draft_pick.notna().values,
            "p": tm.ensemble_success_probs(members, test[tm.SUCCESS_FEATURES], calibrated=False)}))
        print(year, len(test), flush=True)
    return pd.concat(rows, ignore_index=True)


def platt(p, y):
    m = LogisticRegression(C=1e6, max_iter=1000).fit(logit(p).reshape(-1, 1), y)
    return lambda q: m.predict_proba(logit(q).reshape(-1, 1))[:, 1]


def beta(p, y):
    f = lambda q: np.column_stack([np.log(np.clip(q, 1e-6, 1)), -np.log(np.clip(1 - q, 1e-6, 1))])
    m = LogisticRegression(C=1e6, max_iter=1000).fit(f(p), y)
    return lambda q: m.predict_proba(f(q))[:, 1]


def iso(p, y):
    return IsotonicRegression(out_of_bounds="clip", y_min=0.005, y_max=0.98).fit(p, y).predict


METHODS = {"last1": (platt, 1), "last5": (platt, 5), "all": (platt, 99), "beta": (beta, 99), "iso": (iso, 99)}


def score(y, p):
    q = np.clip(p, 1e-6, 1 - 1e-6)
    bins = np.clip((p * 10).astype(int), 0, 9)
    gap = sum((bins == b).sum() * abs(p[bins == b].mean() - y[bins == b].mean()) for b in range(10) if (bins == b).any())
    out = {"brier": np.mean((p - y) ** 2), "logloss": -np.mean(y * np.log(q) + (1 - y) * np.log(1 - q)), "ece": gap / len(y)}
    for name, lo, hi in (("low", 0, .3), ("mid", .3, .7), ("high", .7, 1.01)):
        m = (p >= lo) & (p < hi)
        out[name] = [int(m.sum()), round(float(p[m].mean()), 3), round(float(y[m].mean()), 3)] if m.any() else None
    return {k: round(float(v), 4) if not isinstance(v, (list, type(None))) else v for k, v in out.items()}


def main():
    d = oof_raw()
    for name, (fit, back) in METHODS.items():
        d[name] = np.nan
        for year in range(FIRST_TEST, LAST + 1):
            prev = d[(d.year < year) & (d.year >= year - back)]
            at = d.year == year
            d.loc[at, name] = fit(prev.p.values, prev.y.values)(d.p[at].values)
    d.to_csv("/tmp/oof.csv", index=False)
    t = d[d.year >= FIRST_TEST]
    result = {"test_years": [FIRST_TEST, LAST], "n": len(t), "all": {}, "drafted": {}, "by_year": {}}
    for name in METHODS:
        result["all"][name] = score(t.y.values, t[name].values)
        s = t[t.drafted]
        result["drafted"][name] = score(s.y.values, s[name].values)
        result["by_year"][name] = {int(y): [round(float(g[name].mean()), 3), round(float(g.y.mean()), 3)] for y, g in t.groupby("year")}
    json.dump(result, open(OUT, "w"), indent=1)
    for k in ("all", "drafted"):
        print("\n" + k)
        for name, r in result[k].items():
            print(f"{name:6}", r)
    for name in ("last1", "all"):
        print(name, result["by_year"][name])


if __name__ == "__main__":
    main()
