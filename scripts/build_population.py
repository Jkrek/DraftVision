#!/usr/bin/env python3
"""Every FBS player on a 2016-2019 roster, what the board would have known about
him that season, and what became of him.

The models are trained on about 365 real prospects a draft. The board grades
every player on every roster. This is the data that says how the two differ:
one row per player-season, with the inputs scripts/build_enrichment.py would
have written that year and two outcomes from training_data/combine_outcomes.csv:

  prospect   he was later drafted or invited to the combine
  success    he later met the site's definition of NFL success

Only players whose fifth season fell in or before 2021 are kept, because later
drafts have not had five NFL seasons yet.

Rosters are cfbfastR-data's public files. Recruiting, stats and SP+ need
CFBD_API_KEY, so this runs in Actions: Refresh prospect board, "population".

Run: python scripts/build_population.py out.csv.gz
"""
import os
import sys

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.dirname(HERE), HERE]

import build_enrichment as be  # noqa: E402
import build_training_data as btd  # noqa: E402

SEASONS = range(2016, 2020)       # full defensive stats begin in 2016
FIRST_ROSTER, LAST_LABEL = 2009, 2021
LAST_COHORT = LAST_LABEL - 5      # first season; his fifth-year draft is LAST_LABEL
ROSTER = "https://raw.githubusercontent.com/sportsdataverse/cfbfastR-data/main/rosters/csv/cfb_rosters_{}.csv"
PLAYERS = "https://github.com/nflverse/nflverse-data/releases/download/players/players.csv"


def outcomes():
    """combine_outcomes rows, findable by ESPN id (via nflverse) or by name."""
    co = pd.read_csv(btd.OUT_PATH)
    co = co[co.draft_year.between(min(SEASONS) + 1, LAST_LABEL)].reset_index(drop=True)
    nfl = pd.read_csv(btd.fetch(PLAYERS, "players.csv"), low_memory=False)
    nfl = nfl[nfl.draft_pick.notna() & nfl.espn_id.notna()]
    at = {(int(r.draft_year), int(r.draft_pick)): i for i, r in co[co.draft_pick.notna()].iterrows()}
    by_id = {str(int(r.espn_id)): at[(int(r.draft_year), int(r.draft_pick))] for r in nfl.itertuples()
             if (int(r.draft_year), int(r.draft_pick)) in at}
    by_name = btd.defaultdict(list)
    for i, r in co.iterrows():
        by_name[btd.norm_name(r["name"])].append(i)
    return co, by_id, by_name


def find_outcome(p, season, co, by_id, by_name):
    last = btd.norm_name(p["name"]).split()[-1:]
    i = by_id.get(p["espn_id"])
    if i is not None and btd.norm_name(co.at[i, "name"]).split()[-1:] == last and co.at[i, "draft_year"] > season:
        return i
    school = btd._normalize_team(p["team"])
    hits = [i for i in by_name.get(btd.norm_name(p["name"]), ()) if season < co.at[i, "draft_year"] <= season + 5
            and btd._team_compatible(btd._normalize_team(str(co.at[i, "college"])), school)]
    return hits[0] if len(hits) == 1 else None


def main(out_path):
    rosters = {y: pd.read_csv(btd.fetch(ROSTER.format(y), f"cfb_rosters_{y}.csv"), low_memory=False)
               for y in range(FIRST_ROSTER, max(SEASONS) + 1)}
    first = {}
    for y in sorted(rosters):
        for a in rosters[y].athlete_id.dropna().astype("int64").astype(str):
            first.setdefault(a, y)

    recruits_by_year = {y: btd._cfbd_get("/recruiting/players", {"year": y}) for y in range(2010, max(SEASONS) + 1)}
    stats, be.STAT_SEASONS = None, range(2011, max(SEASONS) + 1)
    be.SEASON = max(SEASONS)
    stats = be.load_stats()
    co, by_id, by_name = outcomes()
    rows = []
    for season in SEASONS:
        teams = btd._cfbd_get("/teams/fbs", {"year": season})
        fbs = {t["school"] for t in teams}
        be.SEASON, be.DRAFT_ANCHOR = season, season + 1
        sp = {btd._normalize_team(r["team"]): float(r["rating"]) for r in btd._cfbd_get("/ratings/sp", {"year": season})
              if r.get("team") and r.get("rating") is not None}
        r = rosters[season]
        r = r[r.team.isin(fbs) & r.athlete_id.notna() & r.last_name.notna()].drop_duplicates("athlete_id")
        players = [{"name": f"{x.first_name} {x.last_name}", "team": x.team, "espn_id": str(int(x.athlete_id)),
                    "position": x.position if isinstance(x.position, str) else "", "height_in": x.height, "weight_lb": x.weight}
                   for x in r.itertuples() if isinstance(x.first_name, str)]
        recruits = [q for y, qs in recruits_by_year.items() if y <= season for q in qs]
        entries = be.enrich(players, recruits, {a: {y: s for y, s in ss.items() if y <= season} for a, ss in stats.items()
                                                if min(ss) <= season}, sp, teams)
        kept = seen = 0
        for p in players:
            e = entries.get(f"{p['name']}|{p['team']}") or {}
            if e.get("espn_id") not in (None, p["espn_id"]):
                e = {"sp_plus": e.get("sp_plus")}  # a namesake's record on the same team
            cohort = min([y for y in (first.get(p["espn_id"]), e.get("recruit_year")) if y])
            i = find_outcome(p, season, co, by_id, by_name)
            seen += i is not None
            if cohort > LAST_COHORT and season > cohort - 1:
                continue
            kept += 1
            rows.append({"season": season, **p, "first_season": cohort,
                         **{k: e.get(k) for k in ("stars", "rating", "national_rank", "recruit_year", "sp_plus",
                                                  "prod_fs_raw", "prod_car_raw", "car_seasons")},
                         "prospect": int(i is not None), "success": int(co.at[i, "nfl_success"]) if i is not None else 0,
                         "draft_year": co.at[i, "draft_year"] if i is not None else None,
                         "draft_pick": co.at[i, "draft_pick"] if i is not None else None})
        nxt = co[(co.draft_year == season + 1) & co.college.map(lambda c: isinstance(c, str))]
        print(f"{season}: {len(players)} FBS players, {kept} kept, {seen} future prospects "
              f"(next draft had {len(nxt)}, {sum(1 for q in rows if q['season'] == season and q['draft_year'] == season + 1)} found)", flush=True)
    pd.DataFrame(rows).to_csv(out_path, index=False)
    print("wrote", len(rows))


if __name__ == "__main__":
    main(sys.argv[1])
