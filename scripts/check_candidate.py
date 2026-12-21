"""Review-only checks against the released success model. Never deploy weights."""
import csv
import hashlib
import json
import math
import sys
from pathlib import Path


# Freeze every field of the release holdout. A new benchmark needs deliberate review.
HOLDOUT_SHA = "1c60f1fe98054e8aacbc65c9b442f10e420f0d13b8f6fa10b727558aa6ada750"


def holdout_digest(path):
    with path.open(newline="") as file:
        rows = sorted(json.dumps(r, sort_keys=True) for r in csv.DictReader(file)
                      if r["draft_year"] in ("2019", "2020"))
    return hashlib.sha256(json.dumps(rows).encode()).hexdigest()


def compare(released, candidate):
    errors = []
    reference, trial = released["serve_gate"]["ensemble"], candidate["serve_gate"]["ensemble"]
    baseline = candidate["serve_gate"]["baseline"]
    for block in (reference, trial, baseline):
        for metric in ("auc", "brier"):
            value = block[metric]
            if type(value) not in (float, int) or not math.isfinite(value) or not 0 <= value <= 1:
                raise ValueError(f"Invalid {metric}")
    if released["evaluation"]["holdout_years"] != candidate["evaluation"]["holdout_years"]:
        errors.append("Holdout years changed")
    key = "test_2019_2020"
    for field in ("rows", "success_positive"):
        if released["evaluation"]["splits"][key][field] != candidate["evaluation"]["splits"][key][field]:
            errors.append(f"Holdout {field} changed")
    if trial["auc"] <= baseline["auc"] or trial["brier"] >= baseline["brier"]:
        errors.append("Candidate failed the heuristic comparison")
    if candidate["serve"] != "ensemble":
        errors.append("Candidate did not select the ensemble")
    if trial["auc"] < reference["auc"] or trial["brier"] > reference["brier"]:
        errors.append("Candidate regressed against released AUC or Brier score")
    for flag in ("serve_av", "serve_pick"):
        if released[flag] and not candidate[flag]:
            errors.append(f"Candidate lost {flag}")
    return {"released": reference, "candidate": trial, "heuristic": baseline,
            "data_changed": released["training_data"]["sha256"] != candidate["training_data"]["sha256"],
            "errors": errors, "status": "blocked" if errors else "ready for human review"}


if __name__ == "__main__":
    old, new = (json.loads(Path(p).read_text()) for p in sys.argv[1:])
    report = compare(old, new)
    data = Path("training_data/combine_outcomes.csv")
    if holdout_digest(data) != HOLDOUT_SHA:
        report["errors"].append("Evaluation rows changed, review the benchmark before comparing")
    if hashlib.sha256(data.read_bytes()).hexdigest() != new["training_data"]["sha256"]:
        report["errors"].append("Training input does not match metadata")
    if report["errors"]:
        report["status"] = "blocked"
    print(json.dumps(report, indent=2))
    sys.exit(int(bool(report["errors"])))
