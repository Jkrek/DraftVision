"""Build training_data/agent_game.json: past draft decisions a visitor can play
against the recorded agents.

  python scripts/build_agent_game.py path/to/agentic-draft-room

The cases and every agent's pick come from that repo; how the careers went
comes from training_data/combine_outcomes.csv. Nothing here calls a model.
"""
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "training_data" / "agent_game.json"
RUN = "claude-haiku-5-5"
SCHOOLS = {"Mississippi": "Ole Miss", "Miami (FL)": "Miami", "Southern California": "USC", "Central Florida": "UCF",
           "Louisiana State": "LSU", "Brigham Young": "BYU", "Texas Christian": "TCU", "Southern Methodist": "SMU",
           "Alabama-Birmingham": "UAB", "Pitt": "Pittsburgh", "Hawaii": "Hawai'i", "Connecticut": "UConn", "Appalachian State": "App State",
           "Southern Mississippi": "Southern Miss", "Massachusetts": "UMass", "Nevada-Las Vegas": "UNLV"}


def school_ids():
    out = {}
    for team_id, (name, *_rest) in json.loads((ROOT / "src/lib/teams.json").read_text()).items():
        out.setdefault(name.lower(), team_id)
    return out


def full(name):
    name = SCHOOLS.get(name.strip(), name.strip())
    return name[:-3] + " State" if name.endswith(" St.") else name


LABELS = {"40 yard s": "40-yard dash", "vertical in": "Vertical", "broad jump in": "Broad jump", "3 cone s": "3-cone", "shuttle s": "Shuttle",
          "bench reps": "Bench", "height in": "Height", "weight lb": "Weight", "stars": "Stars", "national rank": "National rank",
          "years in college": "Years in college", "left early": "Left early", "team strength SP+": "Team rating (SP+)"}
UNITS = {"40 yard s": " s", "3 cone s": " s", "shuttle s": " s", "vertical in": " in", "broad jump in": " in", "bench reps": " reps", "weight lb": " lb"}


def facts(tool, player, case, tools):
    """The same facts the agent read, as [label, value] pairs for a page."""
    if tool == "history":
        won, n = tools.base_rate(player["position"], player["rank"], case.year)
        return [["Similar picks who made it", f"{won} of {n} ({won / n:.0%})" if n >= 5 else "Too few"]]
    raw = {**player["body"], **player["background"]} if tool == "background" else player[tool]
    out = []
    for key, v in raw.items():
        if v is None:
            continue
        if key == "height in":
            v = f"{int(v) // 12}'{v % 12:g}\""
        elif isinstance(v, bool):
            v = "Yes" if v else "No"
        else:
            v = f"{v:,}{UNITS.get(key, '')}"
        out.append([LABELS.get(key, key[:1].upper() + key[1:]), v])
    return out


def main(repo):
    sys.path.insert(0, str(Path(repo).resolve()))
    from draftroom import cases, evaluate, tools

    ids, careers, unknown = school_ids(), {}, set()
    for r in csv.DictReader(open(ROOT / "training_data/combine_outcomes.csv", encoding="utf-8")):
        careers[(r["draft_year"], r["name"], r["position"])] = r
    runs = evaluate.read(Path(repo) / "results" / f"{RUN}.jsonl")
    played = {(r["case"], r["policy"]): r for r in runs if r["flip"] == 0}
    out = []
    for c in cases.load():
        shown = cases.orders(c)[0]  # the order the agents saw, so their reasons still make sense
        answer = []
        for i, p in enumerate(shown.players):
            who = shown.reveal(i)
            r = careers[(str(c.year), who["name"], p["position"])]
            school = full(who["college"])
            if school.lower() not in ids:
                unknown.add(school)
            answer.append({"name": who["name"], "school": school, "teamId": ids.get(school.lower()), "hit": shown.hit(i),
                           "pick": int(float(r["draft_pick"])) if r["draft_pick"] else None,
                           "proBowls": int(float(r["pro_bowls"] or 0)), "started": int(float(r["seasons_started"] or 0))})
        agents = {}
        for policy in evaluate.AGENTS:
            r = played.get((c.id, policy))
            if r:
                agents[policy] = {"pick": r["shown"], "why": r["steps"][-1]["why"],
                                  "looked": [s["choice"][5:] for s in r["steps"] if s["choice"].startswith("look:")],
                                  "scouts": [[s["who"], cases.LETTERS.index(s["choice"])] for s in r["steps"][:-1]] if policy == "panel" else []}
        for rule in ("rank", "history"):
            agents[rule] = {"pick": evaluate.play(rule, c, 0, None)["shown"]}
        out.append({"id": c.id, "year": c.year, "players": [{"position": p["position"], "rank": p["rank"]} for p in shown.players],
                    "looks": {t: [facts(t, p, shown, tools) for p in shown.players] for t in tools.TOOLS},
                    "answer": answer, "agents": agents})
    scores = evaluate.summarize(runs)
    OUT.write_text(json.dumps({
        "model": "Claude Haiku 5.5",
        "scores": {k: round(100 * v["hit"], 1) for k, v in scores.items() if k in ("agent", "one_shot", "panel", "rank", "history")},
        "cases": out}, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(out)} cases, {OUT.stat().st_size // 1024} KB; schools without a color: {sorted(unknown)}")


if __name__ == "__main__":
    main(sys.argv[1])
