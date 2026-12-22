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

## Player photos

One table, [`src/lib/media.js`](../src/lib/media.js), feeds every page. To add a player, save his files under his ESPN id and add a line:

- `public/images/players/<id>.webp`: background removed. He stands in the end zone and gets a large tile on College stars.
- `public/images/action/<id>.webp`: the full photo, shown on his player page.

Everyone else gets his ESPN headshot. Record where each photo came from in [IMAGE_SOURCES.md](IMAGE_SOURCES.md).
