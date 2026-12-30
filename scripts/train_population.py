#!/usr/bin/env python3
"""Fit dv_population's model and measure it on players it has not seen.

For each past season, the success and pick models are first refitted on drafts
up to that spring, so none has seen how these players turned out. The last step
is then scored by leaving out one recruiting class at a time: no player, and no
teammate from his class, is ever on both sides.

Run: python scripts/train_population.py      (reads training_data/population.csv.gz)
"""
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [REPO, os.path.join(REPO, "scripts")]

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score

import calibration_cv
import dv_population as dp
import train_models as tm
from dv_features import (MEASURABLE_COLS, MEASURABLE_Z_FEATURES, SUCCESS_FEATURES, _composite_group,
                         _production_group, position_flags)
from dv_tiers import classify_college_tier

DATA = os.path.join(REPO, "training_data", "population.csv.gz")
PAGE = os.path.join(REPO, "public", "data", "population.json")
BOARD_SIZE = 75  # the live board knows one scouting list of about this length


def load():
    d = pd.read_csv(DATA)
    co = pd.read_csv(tm.TRAINING_DATA_PATH)
    co = co[co.consensus_rank <= BOARD_SIZE]
    rank = {(int(r.draft_year), r.draft_pick if r.draft_pick == r.draft_pick else r.nm): r.consensus_rank
            for r in co.assign(nm=co["name"]).itertuples()}
    # a scouting list ranks the coming draft only
    d["scout_rank"] = pd.Series([rank.get((int(y), p if p == p else n)) if y == s + 1 else None
                                 for y, p, n, s in zip(d.draft_year, d.draft_pick, d["name"], d.season)], dtype=float)
    return d


def features(d):
    """The board's inputs for every past player, plus the models' raw answers."""
    raw, seeds, out = tm.load_raw_rows(), tm.seed_rows(), []
    pos_real = lambda s: s.where(s > 0)
    for season, g in d.groupby("season"):
        known = set(range(2000, season + 1))
        stats = tm.stats_from_ref(raw, known)
        z = tm.apply_z(raw, stats)
        train = pd.concat([z[z.draft_year.isin(known)], seeds], ignore_index=True)
        pos = g.position.fillna("").str.upper()
        f = pd.DataFrame(np.nan, index=g.index, columns=SUCCESS_FEATURES)
        for k, v in pd.DataFrame([position_flags(p) for p in pos], index=g.index).items():
            f[k] = v
        f["conference_tier"] = g.team.map({t: float(classify_college_tier(t)) for t in g.team.unique()})
        f["rec_stars"], f["rec_rating"], f["rec_ranking"] = pos_real(g.stars), pos_real(g.rating), pos_real(g.national_rank)
        years = season + 1 - g.recruit_year
        f["years_in_college"] = years.where(years >= 3).clip(upper=7)
        f["early_declare"] = (years == 3).astype(float).where(years >= 3)
        f["car_seasons"], f["sp_rating"] = pos_real(g.car_seasons), g.sp_plus
        f["consensus_logrank"] = np.log(g.scout_rank)
        t = pd.DataFrame({"_pos_group": [_production_group(p) for p in pos], "_grp": [_composite_group(p) for p in pos],
                          "prod_fs_raw": g.prod_fs_raw.values, "prod_car_raw": g.prod_car_raw.values,
                          **{m: np.nan for m in MEASURABLE_COLS}}, index=g.index)
        t["height_in"], t["weight_lb"] = g.height_in.where(g.height_in > 60), g.weight_lb.where(g.weight_lb > 140)
        t = tm.apply_z(t, stats)
        for k in MEASURABLE_Z_FEATURES + ["prod_fs_z", "prod_car_z"]:
            f[k] = t[k]
        X = f[SUCCESS_FEATURES]
        f["raw_success"] = tm.ensemble_success_probs(tm.fit_success_members(train), X, calibrated=False)
        cls = tm.classifier_expected_pick(tm.ensemble_grade_probs(tm.fit_grade_members(train), X, calibrated=False))
        f["raw_pick"] = np.exp(0.5 * (np.log(tm.ensemble_pick_preds(tm.fit_pick_members(train), X))
                                      + np.log(np.maximum(cls, 1.0))))
        out.append(f)
        print(f"  {season}: {len(g)} players", flush=True)
    f = pd.concat(out).loc[d.index]
    return dp.matrix(f, f.raw_success, f.raw_pick, (d.season - d.first_season + 1).clip(1, 5)), f


def fit(X, y):
    return xgb.XGBClassifier(
        n_estimators=250, max_depth=3, learning_rate=0.04, subsample=0.8, colsample_bytree=0.7, min_child_weight=20,
        reg_lambda=5, random_state=0, eval_metric="logloss",
        monotone_constraints=tuple(dp.MONOTONE.get(k, 0) for k in dp.FEATURES)).fit(X, y)


def pick_report(head, y, p, pick, now, d, listed):
    """How good is the order? Of the players nobody listed, take as many as the
    draft has left after the list, best first: how many were picked?"""
    rows = []
    for season in sorted(d.season.unique()):
        this = (d.season == season).to_numpy()
        pool = np.where(this & ~listed & ((d.season - d.first_season).to_numpy() >= 2))[0]
        n = 262 - int((this & listed).sum())
        rows.append({"season": int(season), "picks": n,
                     **{k: round(float(y[pool[np.argsort(v[pool], kind="stable")[:n]]].mean()), 3) for k, v in (("before", now), ("after", -p))}})
    bands, off = [], ~listed
    for lo, hi in ((0, .03), (.03, .06), (.06, .1), (.1, .2), (.2, .35), (.35, .5), (.5, 1.01)):
        m = off & (p >= lo) & (p < hi)
        bands.append({"from": lo, "players": int(m.sum()), "said": round(float(p[m].mean()), 3), "drafted": round(float(y[m].mean()), 3),
                      "low": round(float(np.percentile(pick[m], 10)), 1), "high": round(float(np.percentile(pick[m], 90)), 1)})
    print(head, rows)
    for b in bands:
        print("   ", b)
    return {"auc": round(float(roc_auc_score(y[off], p[off])), 4), "typical_pick": round(float(np.exp(np.log(pick[off & (y == 1)]).mean())), 1),
            "seasons": rows, "bands": bands}


def report(y, p):
    q = np.clip(p, 1e-6, 1 - 1e-6)
    top = np.argsort(-p, kind="stable")[:int(y.sum())]
    bands = []
    for lo, hi in ((0, .01), (.01, .03), (.03, .1), (.1, .2), (.2, .5), (.5, 1.01)):
        m = (p >= lo) & (p < hi)
        if m.any():
            bands.append({"from": lo, "to": min(hi, 1), "players": int(m.sum()), "said": round(float(p[m].mean()), 4),
                          "made_it": round(float(y[m].mean()), 4)})
    return {"auc": round(float(roc_auc_score(y, p)), 4), "logloss": round(float(-np.mean(y * np.log(q) + (1 - y) * np.log(1 - q))), 5),
            "expected": round(float(p.sum())), "made_it": int(y.sum()),
            "top_n": len(top), "top_n_made_it": round(float(y[top].mean()), 4), "bands": bands}


def past_prospects():
    """Every draft class's prospects with an answer from models that had only
    seen earlier classes, and their scouting rank where they had one."""
    oof, raw = calibration_cv.oof_raw(), tm.load_raw_rows()
    for t, year in ((oof, "year"), (raw, "draft_year")):
        t["at"] = t.groupby(year).cumcount()
    out = oof.merge(raw[["draft_year", "at", "name", "consensus_logrank"]], left_on=["year", "at"],
                    right_on=["draft_year", "at"], suffixes=("", "_raw"))
    assert len(out) == len(oof) and (out["name"] == out["name_raw"]).all()
    out["listed"] = out.consensus_logrank <= np.log(BOARD_SIZE)
    return out


def curve(cols, y):
    m = LogisticRegression(C=1e6, max_iter=1000).fit(np.column_stack(cols), y)
    return m, [round(float(v), 5) for v in (m.intercept_[0], *m.coef_[0])]


def main():
    d = load()
    X, f = features(d)
    y, cohort = d.success.to_numpy(), d.first_season.clip(2012).to_numpy()
    listed, past = d.scout_rank.notna().to_numpy(), past_prospects()
    held = np.zeros(len(d))
    for c in np.unique(cohort):
        fold = (cohort != c) & ~listed
        held[cohort == c] = fit(X[fold], y[fold]).predict_proba(X[cohort == c])[:, 1]
    for season in np.unique(d.season):  # drafts up to that spring only
        a, at = past[past.listed & (past.year <= season)], listed & (d.season == season).to_numpy()
        m, _ = curve([dp.logit(a.p), a.consensus_logrank], a.y)
        held[at] = m.predict_proba(np.column_stack([dp.logit(f.raw_success[at]), np.log(d.scout_rank[at])]))[:, 1]
    before = joblib.load(tm.SUCCESS_CALIBRATED_PATH)["model"].predict_proba(dp.logit(f.raw_success).reshape(-1, 1))[:, 1]

    fit(X[~listed], y[~listed]).get_booster().save_model(dp.MODEL_PATH)
    a = past[past.listed]
    _, on_list = curve([dp.logit(a.p), a.consensus_logrank], a.y)
    _, prospect = curve([dp.logit(past.p)], past.y)
    drafted, picks = d.draft_pick.notna().to_numpy(), {}
    for head, target in (("april", drafted & (d.draft_year == d.season + 1).to_numpy()), ("ever", drafted)):
        target, p = target.astype(int), np.zeros(len(d))
        for c in np.unique(cohort):
            fold = (cohort != c) & ~listed
            p[cohort == c] = fit(X[fold], target[fold]).predict_proba(X[cohort == c])[:, 1]
        pick = np.where(target == 1, d.draft_pick.fillna(300), 300.0)
        picks[head] = pick_report(head, target, p, pick, f.raw_pick.to_numpy(), d, listed)
        fit(X[~listed], target[~listed]).get_booster().save_model(dp.PICK_PATHS[head])
    meta = {"picks": picks, "features": dp.FEATURES, "players": int(d.espn_id.nunique()), "player_seasons": len(d),
            "seasons": [int(d.season.min()), int(d.season.max())], "held_out_by": "recruiting class",
            "before": report(y, before), "after": report(y, held),
            "listed_check": {"players": int(listed.sum()), "said": round(float(held[listed].mean()), 4), "made_it": round(float(y[listed].mean()), 4)},
            "by_class": [{"first_season": int(c), "expected": round(float(held[cohort == c].sum()), 1),
                          "before": round(float(before[cohort == c].sum()), 1), "made_it": int(y[cohort == c].sum())} for c in np.unique(cohort)],
            "listed": dict(zip(("intercept", "model", "log_rank"), on_list)), "prospect": dict(zip(("intercept", "model"), prospect)),
            "prospect_classes": [int(past.year.min()), int(past.year.max())]}
    with open(dp.META_PATH, "w") as fh:
        json.dump(meta, fh, indent=1)
    with open(PAGE, "w") as fh:  # what the Track record page shows
        json.dump({k: meta[k] for k in ("players", "player_seasons", "seasons", "before", "after", "picks")}, fh, indent=1)
    for k in ("before", "after"):
        print(k, {a: b for a, b in meta[k].items() if a != "bands"})
        for b in meta[k]["bands"]:
            print("   ", b)
    print(meta["by_class"], meta["listed_check"], meta["listed"], meta["prospect"])


if __name__ == "__main__":
    main()
