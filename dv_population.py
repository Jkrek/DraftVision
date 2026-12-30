"""The chance a college player succeeds in the NFL, counting everyone who never
gets near it.

The success models learn from about 365 real prospects a draft. Asked about a
backup guard, they answer as if he were one of the 365. This last step is
learned from every FBS player on the 2016-2019 rosters
(training_data/population.csv.gz), so it also knows what a player who never
becomes a prospect looks like. It reads the success models' raw answer, the
pick model's raw answer, his year in school and the same inputs they had.

A player on the scouts' list is a prospect, so the crowd says nothing about
him. His chance comes from how the listed players of fifteen past drafts did,
given his rank and the success models' answer.

scripts/train_population.py fits it and scores it on held-out recruiting
classes; models/population_success.json is the fitted trees and
models/population_success_meta.json the measured results.
"""
import json
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(HERE, "models", "population_success.json")
META_PATH = os.path.join(HERE, "models", "population_success_meta.json")

# From the feature row the success models read (dv_features.SUCCESS_FEATURES).
FROM_ROW = ["rec_rating", "rec_stars", "prod_fs_z", "prod_car_z", "car_seasons", "sp_rating",
            "conference_tier", "early_declare", "position_qb", "position_rb", "position_wr", "position_te",
            "position_db", "position_lb", "position_dl", "position_ol", "position_other"]
FEATURES = ["model_logit", "pick_log", "year_in_school"] + FROM_ROW
# A better player on any one of these can never come out with a lower chance.
MONOTONE = {"model_logit": 1, "pick_log": -1, "rec_rating": 1, "rec_stars": 1,
            "prod_fs_z": 1, "prod_car_z": 1, "sp_rating": 1}
CLASS_YEARS = {"FR": 1, "SO": 2, "JR": 3, "SR": 4, "GR": 5}

# The first board graded this way. Older weekly boards used another scale, so
# movement from one of those to one of these is not movement.
FIRST_BOARD = "2026-12-30"

_loaded = {"booster": None, "meta": None}


def logit(p):
    p = np.clip(np.asarray(p, dtype=float), 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def matrix(rows, raw_success, raw_pick, year_in_school):
    """The model's inputs: `rows` is a DataFrame holding FROM_ROW."""
    return np.column_stack([logit(raw_success), np.log(np.clip(np.asarray(raw_pick, dtype=float), 1.0, 300.0)),
                            np.clip(np.asarray(year_in_school, dtype=float), 1, 5),
                            rows[FROM_ROW].to_numpy(dtype=float)])


def year_in_school(season, recruit_year=None, class_year=None):
    """1 for a true freshman to 5; the longer of his recruiting class and
    ESPN's label, because a redshirt freshman has been there two years."""
    years = [CLASS_YEARS.get(str(class_year or "").upper().strip())]
    try:
        years.append(int(season) - int(recruit_year) + 1)
    except (TypeError, ValueError):
        pass
    years = [y for y in years if y]
    return float(min(5, max(1, max(years)))) if years else float("nan")


def load():
    if _loaded["booster"] is None:
        import xgboost as xgb
        booster = xgb.Booster()
        booster.load_model(MODEL_PATH)
        with open(META_PATH) as fh:
            _loaded["meta"] = json.load(fh)
        if _loaded["meta"]["features"] != FEATURES:
            raise RuntimeError("population model and dv_population.FEATURES disagree")
        _loaded["booster"] = booster
    return _loaded["booster"], _loaded["meta"]


def _sigmoid(z):
    return 1 / (1 + np.exp(-np.asarray(z, dtype=float)))


def listed_chance(raw_success, log_rank):
    """0-1 for players on a scouting list, from fifteen drafts of them."""
    c = load()[1]["listed"]
    return _sigmoid(c["intercept"] + c["model"] * logit(raw_success) + c["log_rank"] * np.asarray(log_rank, dtype=float))


def chance(rows, raw_success, raw_pick, year):
    """0-1 chances for college players. `rows` holds FROM_ROW and
    consensus_logrank, which is blank for players no list mentions."""
    import xgboost as xgb
    crowd = load()[0].predict(xgb.DMatrix(matrix(rows, raw_success, raw_pick, year)))
    log_rank = rows["consensus_logrank"].to_numpy(dtype=float)
    return np.where(np.isfinite(log_rank), listed_chance(raw_success, log_rank), crowd)


def prospect_chance(raw_success):
    """0-1 for someone already known to be a prospect, such as an NFL player."""
    c = load()[1]["prospect"]
    return float(_sigmoid(c["intercept"] + c["model"] * logit(raw_success)))
