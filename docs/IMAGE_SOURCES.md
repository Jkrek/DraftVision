# Image and video sources

The site shows photographs and footage of real players and teams. Nothing in
this repository records where each file came from or what licence covers it.
Fill in the two right-hand columns; anything that cannot be sourced should be
replaced before the site is promoted more widely.

| File | Used on | Source | Licence / permission |
|---|---|---|---|
| `public/images/players/*.webp` | Cutouts: home, player pages, College stars, Compare, Predict, sign-up, 404 | Background removed from the photos below | |
| `public/images/action/` 5079629, 4870906, 5079689, 5219834, 5141684, 5146735, 5141629, 5177084, 5117455, kemon-spell | Page headers, player pages, home tiles | Supplied by Jared 2026-12-22, original source not recorded | |
| `public/images/action/` 5079720, 5197065, 4870921, 5079709, 5159175, 5158949, ohio-state | Page headers, player pages | Copies of files already in `public/images/` | |
| `public/images/recruits/*.webp` | Recruits header | Supplied by Jared 2026-12-22, original source not recorded | |

Files are named by ESPN player id; `src/lib/media.js` says who is who. The
originals under `public/images/CFB Content/` are no longer shown directly.

Loaded from other sites at view time, not stored here:

| What | From | Note |
|---|---|---|
| Player headshots | `a.espncdn.com/i/headshots/college-football/players/full/<id>.png` | Hot-linked from ESPN's CDN. The Past drafts page uses an NFL one for Jalen Hurts |
| College and NFL team logos | `a.espncdn.com/i/teamlogos/...` | Hot-linked; team marks are trademarks of their schools and clubs |

The footer already states that DraftVision is not affiliated with the NFL,
NFLPA or any team. That statement does not grant a licence to the images.
