# How DraftVision checks a release

## Weekly board

The [refresh job](../.github/workflows/refresh-board.yml) reads its reference from the original Git checkout, before any new board is committed. After ranking players, it compares the proposed cache with that reference. A failure stops publication. Look for the board-quality artifact or the workflow summary, inspect the source feeds and rerun after fixing the cause. The live cache stays in place.

- Require a newer timestamp, unique numeric ESPN IDs, a consistent row count and finite probabilities in the range 0–100.
- Block if the board loses over 10% of its rows, the number with live stats falls by over 10%, or live coverage disappears.
- Block if the largest gap between the old and new cumulative distributions of starter probabilities exceeds 0.10. This is a two-sample KS distance, measured across the entire board. A shift can be legitimate during roster turnover. It does not establish a loss of accuracy.

The limits are initial operational choices. Across 15 consecutive historical comparisons from September 8 to December 16, 2026, the largest observed distance was 0.01964. Earlier snapshots lacked stable IDs. These are retrospective checks. A true assessment of future accuracy requires eventual NFL outcomes.

To replay the latest pair from that period, run from the repository root.

```bash
python scripts/monitor_board.py training_data/board_history/board_2026-12-08.json training_data/board_history/board_2026-12-16.json
python tests/test_reliability.py
```

## Retraining

[Candidate training](../.github/workflows/candidate.yml) runs on changes to labeled outcomes, training logic, features or the gate, and can also be run manually. A weekly refresh of unlabeled predictions does not trigger training. Each run fits the models in a disposable checkout with read-only repository access. Review the summary and download the evidence from Actions within 14 days.

The [comparison](../scripts/check_candidate.py) freezes the 733 evaluation rows from 2019–20, verifies the input digest, and requires higher AUC and lower Brier score than the heuristic. It blocks regression on either metric against the checked-in reference and checks that enabled pick and career value heads remain enabled. Before promoting anything, review the other heads, interval coverage, calibration by position, feature changes and rolling-year results. The job has no deployment step.

| Success model | ROC AUC ↑ | Brier ↓ |
| --- | ---: | ---: |
| Heuristic | 0.5989 | 0.3137 |
| Checked-in model | 0.8112 | 0.1292 |
| [Candidate run](https://github.com/Jkrek/DraftVision/actions/runs/50729734679) | 0.8137 | 0.1279 |

The input data did not change. Differences on a reused holdout can reflect the fitting environment and run variation. This comparison alone gives no reason to replace the live model.

## Do the scouts choose a player or a slot?

The [rotation workflow](../.github/workflows/rotation-audit.yml) distributes offline inference across six draft years, with up to three runners at once. Each year supplies two disjoint four-player groups. A worker rotates each group four ways, rebuilding every evidence field in display order. The scorer reverses the rotation before comparing identities. Results are rejected for missing, duplicate or unexpected trials.

[First run](https://github.com/Jkrek/DraftVision/actions/runs/50729530677) with the pinned Qwen2.5 0.5B model. Each policy sees the same 12 groups in 48 presentations. The outcomes repeat and must not be treated as 48 independent samples.

| Policy | First slot | Same player in all orders | Successful picks | Median latency |
| --- | ---: | ---: | ---: | ---: |
| Consensus rank | 12/48 | 12/12 | 44/48 | — |
| One selector | 48/48 | 0/12 | 39/48 | 868 ms |
| Panel | 48/48 | 0/12 | 39/48 | 7,094 ms |

Both learned policies always chose the first option. That reproduces the pool's success rate by construction. The panel adds latency and gives no evidence of better selection here. The public ranking continues to use the predictive model. This experiment does not measure the optional browser model.

Run the offline regression checks with `python tests/test_rotation_audit.py`. To recompute the full summary from the six downloaded cohort JSON files, place them together in a directory and run `python scripts/rotation_audit.py PATH_TO_DIRECTORY`.
