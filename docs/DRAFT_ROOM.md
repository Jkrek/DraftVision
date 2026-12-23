# The AI Draft Room

The page is a game: [out-draft the agents](https://draft.jkrek.com/draft-room). Four real prospects from a 2010 to 2021 draft, names hidden, three lookups, one pick. The agents' picks are recordings of the published Claude Haiku 5.5 run in [agentic-draft-room](https://github.com/Jkrek/agentic-draft-room), so playing never calls a model.

To refresh it after a new run there: `python scripts/build_agent_game.py path/to/agentic-draft-room`, which rewrites `training_data/agent_game.json`.

Everything below is about the older panel, which still answers "put a team on the clock" at the bottom of the page.

---

# Does a scouting panel make better picks?

[Open the Draft Room](https://draft.jkrek.com/draft-room) · [Recorded cases](../models/room_examples.json) · [Historical outcomes](room_eval.json) · [Order audit](room_order.json)

Start with New Orleans at pick seven. The model favors Cam Coleman. The recorded panel picks Ellis Robinson IV. Compare the contracts and the starter projections, then move the contract slider to find where your own ranking changes. Cincinnati at 12 is a second, different case.

## Decision design

The board supplies the default leader. The page uses the latest projection data for a current-board query and freezes the data behind both recorded examples. This is a hypothetical first round. Candidates projected earlier are treated as gone. From the top 50 verified player rows, the room takes the next three by projected slot plus the remaining candidate with the greatest contract pressure, breaking ties by success probability. A scenario with fewer than four verified candidates fails closed.

The slider adds an optional preference bonus to starter probability in percentage points. The bonus is the slider value multiplied by the fraction of starters with expiring contracts, counting next season at half weight. Where a position label maps to several groups the highest pressure wins. Missing groups get zero bonus. This is a user preference score. It never changes the predicted probability or re-trains the model.

[Four read-only tools](../dv_tools.py) supply roster needs, board rows, player comparisons and the model card. Historical context counts successes among players at the same position with consensus rank within 15 of the current projected pick in 2010–20. Fewer than five observations are suppressed. The ranks come from different systems. The comparison is descriptive. The panel receives no verified combine measurements for this board. The athletic role can consult a second record but cannot supply a speed claim.

## What the test found

[Evaluation run](https://github.com/Jkrek/DraftVision/actions/runs/50708370712) · [Order test](https://github.com/Jkrek/DraftVision/actions/runs/50708905281)

| Policy | Selected a player labeled successful | Median inference | Model calls |
|---|---:|---:|---:|
| Best consensus rank | 11/12 | None | 0 |
| One Qwen selector | 11/12 | 0.88 s | 1 |
| Three scouts, skeptic and chair | 11/12 | 7.56 s | 8 |

**Both model policies chose the first displayed option in every historical case.** They selected the same player as consensus only once. A high hit rate here gives little assurance about decision quality. Of the 48 prospects, 39 already carried the success label. The extra model calls bought no additional successful selections.

Two groups of four prospects per year come from the 2015–20 consensus top 32, starting at offsets 0 and 12 after filtering for labeled rows. Candidate order is shuffled with seed 42. The historical prompt only contains position, consensus rank, speed score and production, hiding names and outcomes. Historical team needs are unavailable, so this is a separate three-scout task. It cannot establish whether a team would draft better or whether the full live panel improves DraftVision's predictive models.

## What happens when the names move?

I rotated each four-player shortlist through all four starting positions, keeping the records attached to the same players. The recorded panel made **three different selections for New Orleans**. Ellis Robinson IV received two final picks, Cam Coleman one and A.J. Holmes Jr. one. Cincinnati produced four different picks in four runs. Single-agent selection counts were the same for both groups. The app surfaces that instability next to the votes and ranks by the predictive model unless the visitor sets an explicit roster preference. The test measures robustness to order. Neither case has an observed career outcome yet.

## How an agent run works

Each specialist starts with one record and chooses a second record before voting. A skeptic challenges a candidate. The general manager sees all evidence, votes and dissent, then picks from the shortlist. The chair can disagree with the majority. This is a bounded workflow of role-specific model calls. It cannot edit a board, call arbitrary tools or execute a transaction.

The two saved examples use four scouts and ten calls. [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) runs locally using constrained decoding. Each output is one allowed choice. The app renders facts from the original data, keeping names, projections and vote records separate. The workflow pins the exact model revision and checksum. Timings exclude loading weights.

A saved panel is replayed only for matching evidence. A browser with an already available [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) can run a new panel on device with isolated contexts, constrained selections and a 90 second time limit. That browser model is distinct from the Qwen experiment. On other browsers, the live board, preference slider and recorded examples work without a model download or paid key.

## Verify or rerun

Use the [scout workflow](../.github/workflows/agents.yml) and [order workflow](../.github/workflows/order.yml) to regenerate decision records. The latter rotates the same saved names and their evidence together. To run locally, install llama-cpp-python 0.3.38 in a separate Python 3.11 environment. Point MODEL at the Q4_K_M GGUF from the linked model repository.

```bash
python scripts/run_room.py "$MODEL" --case NO:7 --case CIN:12 --evaluate
python scripts/freeze_room.py NO:7 CIN:12
python scripts/rotate_room.py "$MODEL"
python scripts/score_room.py --update
```

To check published results without weights, run `python scripts/score_room.py` and `python tests/test_room.py` with the application dependencies installed.
