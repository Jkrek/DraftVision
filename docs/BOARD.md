# How the draft board is ordered

`GET /api/board` is the model's ranking with two things applied on top. The code is [`dv_board.py`](../dv_board.py).

## Who is in the class

The weekly build guesses a player's draft class from his year in school. [`training_data/draft_status.json`](../training_data/draft_status.json) corrects it with announced decisions, each with its source.

```
python scripts/draft_status.py list
python scripts/draft_status.py set "Arch Manning" declared --team Texas --date 2027-01-05 --source https://...
```

A returning player moves to the next class. A player with no entry keeps the class the build gave him.

## What Kalshi traders are paying

The board uses a price when both sides of the quote are close (15 cents or less apart), or when nobody will pay more than 10 cents. The price is averaged with the model's own chance in log-odds, and the player moves to the rank that carries the blended chance. Everyone without a price keeps the model's order around him.

The market gets half the say until 30 days before the draft, rising to 90% two days before. That comes from one draft:

| 2026 draft, Brier score (lower is better) | Model | Half and half | Market |
| --- | ---: | ---: | ---: |
| Top 10, 2 days out | 0.107 | 0.065 | 0.037 |
| Top 5, 2 days out | 0.049 | 0.034 | 0.032 |
| Round 1, 2 days out | 0.135 | 0.114 | 0.103 |
| Top 10, 30 days out | 0.114 | 0.096 | 0.088 |
| Top 5, 30 days out | 0.075 | 0.059 | 0.059 |
| Top 10, 60 days out | 0.119 | 0.122 | 0.166 |

Two months out the market was not better, so it does not get more than half. Re-run `python scripts/backtest_market_blend.py` after the 2027 draft before changing the weights.

After a restart the board uses the prices the weekly job saved in `training_data/board_quotes.json` until live ones arrive, so the order does not jump. Saved prices older than 14 days are ignored.

Prices only say where a player will be picked. His chance of NFL success is the model's alone.

## Pictures: jerseys for players, photos for pages

Every player is drawn the same way, by [`PlayerArt`](../src/components/PlayerArt.js): his jersey in his school's colors with his name and number, and his ESPN headshot in front when there is one. That works for all 15,000. Photos and cutouts are only for page headers, banners and the recruits page, from the table in [`src/lib/media.js`](../src/lib/media.js). Record where each one came from in [IMAGE_SOURCES.md](IMAGE_SOURCES.md).

- School colors: `src/lib/teams.json`, rebuilt by `python scripts/build_teams.py`.
- Jersey numbers and each player's weekly line: `training_data/field.json`, rebuilt with the board.

ESPN lists many players only as OL, DL or DB. `training_data/positions.json` holds the exact position for top prospects where outside boards agree. Add a player there when he shows up at the wrong spot on a depth chart. The models still use ESPN's label.

## Mock draft

`training_data/nfl_teams.json` has each NFL team's colors and the numbers its roster is wearing. The weekly job runs `python dv_nfl.py`, which keeps the old file if ESPN comes back incomplete. The rules are in [`rookie.js`](../src/components/pages/simulator/rookie.js):

- **Number.** He keeps his college number if NFL rules allow it at his position and nobody on the roster has it. If not, he takes the nearest free one with the same last digit. Retired numbers are not checked.
- **Depth chart.** He goes to the spot at his position whose starter's contract ends first. If that contract ends after this season he is listed first; otherwise he sits second.
