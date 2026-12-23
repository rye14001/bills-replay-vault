# Bills Replay Vault

A mobile-friendly dashboard of every free, official full-game Buffalo Bills replay — 23 games from the 1989 AFC Divisional to the 2026 season.

- Filters: search, season, opponent, key player, game type, result, location, sort (filters are kept in the URL, so filtered views can be shared)
- YouTube thumbnails, score, date, key players and a direct Watch link on every card
- Dark red / royal blue theme with cursor spotlight and sparkle trail (off on touch devices and for reduced-motion users)

## Sources
Only full games posted by the NFL's own YouTube channel ([@NFL](https://www.youtube.com/@NFL)) are listed. No fan uploads.
Key players are editorial picks, not an official list.

## Adding a game
Add an entry to `games.js` (YouTube video ID, date, season, opponent, score, location, key players) and its runtime to the `DUR` map in `app.js`.

## Run locally
Open `index.html` in a browser, or serve the folder: `python -m http.server`.

---
Unofficial fan page. Not affiliated with, endorsed by, or sponsored by the Buffalo Bills or the NFL. Team names and logos are trademarks of their respective owners.
