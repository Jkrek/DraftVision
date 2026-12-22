#!/usr/bin/env python3
"""Post-rebuild board pass — run after build_prospect_cache.py.

0. Declarations: training_data/draft_status.json moves players who declared
   into the draft class and players who went back out of it (dv_board).
1. Nominal picks: rank each row's raw model_pick within its draft class —
   the class's #1-ordered player is its projected #1 pick. The conformal
   interval gets the SAME treatment: pick_range_raw {lo, hi} (raw model-pick
   floats from /predict) is re-ranked against the rebuilt board and written
   to pick_lo / pick_hi. The served pick_range lo/hi were ranked against the
   board the server had loaded — the previous week's — and are used only as
   a fallback when pick_range_raw is absent (caches built before the field).
2. Grade cutoffs: recompute the letter-grade percentile cutoffs from the new
   success-probability distribution (print them; XGBOost.py's
   compute_prospect_grade constants must be updated to match).
3. Relabel every row: prospect grade from the new cutoffs, draft projection
   from the 11-bucket nominal-pick ladder (Generational = nominal <= 2 AND
   top-3 board success probability).
4. Rewrite today's board_history snapshot + board_movers.json from the
   relabelled rows (build_prospect_cache.write_board_history, rewrite=True)
   so the weekly ledger scores post-processed grades/picks, and movers are
   diffed against LAST week's snapshot rather than the pre-relabel file.
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import dv_field  # noqa: E402
from build_prospect_cache import write_board_history  # noqa: E402
from dv_board import (  # noqa: E402,F401 — re-exported for the tests and tools
    MIN_CLASS_ROWS, apply_draft_status, apply_nominal_picks, class_pick_arrays,
    generational_cut, ladder, load_status, nominal_rank)

CACHE = "training_data/prospect_cache.json"

GRADE_PCTS = [("A+", 98), ("A", 95), ("A-", 90), ("B+", 80), ("B", 70),
              ("B-", 55), ("C+", 45), ("C", 35), ("C-", 10)]


def main() -> int:
    with open(CACHE) as f:
        cache = json.load(f)
    # 0) declarations: the builder guessed each class from the player's year in
    #    school; players who declared or went back are moved before ranking
    rows = cache["prospects"] = apply_draft_status(cache["prospects"], load_status())

    # 1) nominal picks (+ interval bounds) by class rank of raw model_pick
    apply_nominal_picks(rows)
    n_bounds = sum(1 for p in rows if p.get("pick_lo") is not None)
    n_raw = sum(1 for p in rows if p.get("pick_lo") is not None
                and isinstance(p.get("pick_range_raw"), dict)
                and p.get("projected_pick") is not None)
    print(f"pick bounds: {n_bounds}/{len(rows)} rows "
          f"({n_raw} re-ranked from pick_range_raw against the rebuilt board, "
          f"{n_bounds - n_raw} fell back to the served pick_range)")

    # 2) grade cutoffs from the new sp distribution
    sps = sorted((float(p.get("success_probability") or 0) for p in rows), reverse=True)
    n = len(sps)
    cuts = [(g, round(sps[min(n - 1, int(n * (100 - pct) / 100))], 1)) for g, pct in GRADE_PCTS]
    print("NEW GRADE CUTOFFS (update compute_prospect_grade in XGBOost.py):")
    for g, v in cuts:
        print(f"    if p >= {v}: return \"{g}\"")

    def grade_of(sp):
        for g, v in cuts:
            if sp >= v:
                return g
        return "D"

    # 3) relabel
    gen_cut = generational_cut(rows)
    for p in rows:
        sp = float(p.get("success_probability") or 0)
        p["grade"] = grade_of(sp)
        lab = ladder(p.get("projected_pick"), sp, gen_cut)
        if lab:
            p["draft_grade"] = lab

    with open(CACHE, "w") as f:
        json.dump(cache, f, separators=(",", ":"))

    # 4) ledger: rewrite today's snapshot (+ .sha256 sidecar) and movers from
    #    the post-processed rows. The builder's own snapshot was pre-relabel.
    write_board_history(rows, cache.get("generated_at") or "", rewrite=True,
                        cache_path=CACHE)

    # 5) the home page's field: jersey numbers and each player's weekly line
    field = dv_field.build(rows)
    print(f"field: {len(field['jersey'])} jersey numbers, {len(field['lines'])} players moved 3+ points")

    from collections import Counter
    print("\nprojection distribution:", dict(Counter(p.get("draft_grade") for p in rows).most_common(14)))
    print("generational:", [p["name"] for p in rows if p.get("draft_grade") == "Generational"])
    print("top5:", [p["name"] for p in rows if p.get("draft_grade") == "Top 5 Pick"][:12])
    return 0


if __name__ == "__main__":
    sys.exit(main())
