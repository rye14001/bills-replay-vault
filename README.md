# Bills Replay Vault

A mobile-friendly dashboard of Buffalo Bills full-game replays: 26 free games the NFL posted on YouTube (1989 to 2026), plus every Bills game since 2009 that's available on NFL+.

- Filters: search, season, opponent, key player, game type, availability (free / NFL+), result, location, collection (filters are kept in the URL); Sort, Favorites, By season and Surprise me sit above the cards
- Videos open on YouTube (the NFL blocks its videos from playing on other sites); *Surprise me* opens a game's details with its own link (`?game=YYYY-MM-DD`)
- Cards grouped by season with the record and how the season ended (toggle *By season*); click a season to collapse it
- Next game card with a live countdown; a ★ on each card saves favorites in your browser, and a link button copies a link to that game
- Collections (`collections.js`, the Collection filter): sets of games picked by a rule or a list of game dates; add one by adding an entry there
- Box score link to the NFL.com game center for every game since 2009
- Installable on a phone's home screen (`manifest.webmanifest`, `sw.js`); the page itself opens offline
- YouTube thumbnails, score, date, key players and a direct Watch link on every card
- Cards flip to show a game summary, Josh Allen's stat line and every link for that game
- Official NFL game highlights for every Josh Allen game (2018 to now), used when there's no free full game
- Dark red / royal blue theme with cursor spotlight and sparkle trail (off on touch devices and for reduced-motion users)

## Sources
- **Free:** full games posted on the NFL's own YouTube channel ([@NFL](https://www.youtube.com/@NFL)). No fan uploads.
- **NFL+:** the "Full game NFL+" button uses NFL's own replay link (sign in or subscribe, then it opens that game's replay).
- Schedules, scores and key players (2009+) come from [nflverse](https://github.com/nflverse). Pre-2009 key players are editorial picks.

## Updating the data
`games.js` is generated. To add a free replay, add it to `tools/free_games.json`; then rebuild (this also picks up new games each week):

    python tools/build_games.py --check-links

The script downloads nflverse data into `tools/.cache/` and checks every NFL.com link.

Game summaries and stat lines live in `tools/summaries.csv` (opens in Excel; Era is "Allen" or "Earlier"). `tools/make_summaries.py` adds a row for any replay missing from it, written from nflverse play-by-play and stats; it never changes rows that are already there, so hand edits stick. Highlight videos are looked up on the NFL's YouTube channel and saved in `tools/highlights.json` (hand-edit to fix a match):

    python tools/make_summaries.py       # only adds games not already in summaries.csv
    python tools/find_highlights.py      # only searches games not already in highlights.json
    python tools/build_games.py

## Automatic updates
`.github/workflows/update.yml` runs every Monday, Tuesday and Friday at 14:00 UTC (and on demand from the Actions tab → *Update replays* → *Run workflow*). It:

1. adds an NFL+ card and a data-written summary row for each new Bills game once nflverse posts its play-by-play (`make_summaries.py`),
2. checks the NFL channel's newest ~500 uploads plus a "Bills full game" search for new free full games (`find_free_games.py`, rules in `free_game_rules.py`); a video that names exactly one Bills game is added to `free_games.json` automatically,
3. looks up the official NFL highlight video, retrying this season's misses (`find_highlights.py`),
4. rebuilds `games.js` and verifies new NFL.com links (`build_games.py --check-links`),
5. opens an issue labelled `free-game-review` for any free-game video it can't place, and sends a phone alert (`review_issues.py`),
6. commits only if something changed, and redeploys GitHub Pages. A failed run also sends a phone alert.

**Approving a video:** reply on its issue with `approve` (or `approve date=YYYY-MM-DD`; for games before 1999 add `score=BILLS-OPP loc=home|away|neutral`, optionally `summary="..."`), or `reject`. `.github/workflows/approve.yml` applies it, rebuilds and redeploys. Only the repo owner's comments count.

**Phone alerts:** sent with [ntfy](https://ntfy.sh) to the private topic stored in the `NTFY_TOPIC` repository secret. Subscribe to that topic in the ntfy app.

**Health check:** `.github/workflows/health.yml` runs every Wednesday (`tools/health_check.py`). It checks that the live site loads, that every YouTube video is still public, and that a sample of NFL.com links still open. If something is wrong, it sends a phone alert.

Optional: add a repository secret `YT_API_KEY` (a YouTube Data API v3 key) so searches use the official API instead of YouTube's pages.

## Run locally
Open `index.html` in a browser, or serve the folder: `python -m http.server`.

---
Unofficial fan page. Not affiliated with, endorsed by, or sponsored by the Buffalo Bills or the NFL. Team names and logos are trademarks of their respective owners.
