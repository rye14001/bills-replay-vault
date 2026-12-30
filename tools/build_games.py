"""Build games.js for the Bills Replay Vault.

Merges:
  * tools/free_games.json  - hand-curated free full-game replays posted by the NFL on YouTube
  * nflverse schedule + weekly player stats (2009+) - one NFL+ card per played Bills game

Usage:  python tools/build_games.py [--check-links]
Data files are cached in tools/.cache (git-ignored).
"""
import time, csv, io, json, os, re, sys, urllib.request, concurrent.futures as cf
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", ".cache")
FIRST_NFLPLUS_SEASON = 2009
os.makedirs(CACHE, exist_ok=True)

def fetch(url, name, max_age_h=None):
    """Download once into tools/.cache; re-download when older than max_age_h (data that still changes)."""
    path = os.path.join(CACHE, name)
    stale = max_age_h is not None and os.path.exists(path) and time.time() - os.path.getmtime(path) > max_age_h * 3600
    if stale or not os.path.exists(path):
        print("downloading", name, file=sys.stderr)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "replay-vault-build"}), timeout=120) as r:
            data = r.read()
        with open(path + ".part", "wb") as f: f.write(data)
        os.replace(path + ".part", path)                 # never leave a half-written file behind
    return path

# ---- team names -------------------------------------------------------------
NICK = {"ARI": "Cardinals", "ATL": "Falcons", "BAL": "Ravens", "BUF": "Bills", "CAR": "Panthers", "CHI": "Bears",
        "CIN": "Bengals", "CLE": "Browns", "DAL": "Cowboys", "DEN": "Broncos", "DET": "Lions", "GB": "Packers",
        "HOU": "Texans", "IND": "Colts", "JAX": "Jaguars", "KC": "Chiefs", "LA": "Rams", "STL": "Rams",
        "LAC": "Chargers", "SD": "Chargers", "LV": "Raiders", "OAK": "Raiders", "MIA": "Dolphins", "MIN": "Vikings",
        "NE": "Patriots", "NO": "Saints", "NYG": "Giants", "NYJ": "Jets", "PHI": "Eagles", "PIT": "Steelers",
        "SEA": "Seahawks", "SF": "49ers", "TB": "Buccaneers", "TEN": "Titans", "WAS": "Commanders"}
CITY = {"ARI": "Arizona", "ATL": "Atlanta", "BAL": "Baltimore", "CAR": "Carolina", "CHI": "Chicago", "CIN": "Cincinnati",
        "CLE": "Cleveland", "DAL": "Dallas", "DEN": "Denver", "DET": "Detroit", "GB": "Green Bay", "HOU": "Houston",
        "IND": "Indianapolis", "JAX": "Jacksonville", "KC": "Kansas City", "LA": "Los Angeles", "STL": "St. Louis",
        "LAC": "Los Angeles", "SD": "San Diego", "LV": "Las Vegas", "OAK": "Oakland", "MIA": "Miami", "MIN": "Minnesota",
        "NE": "New England", "NO": "New Orleans", "NYG": "New York", "NYJ": "New York", "PHI": "Philadelphia",
        "PIT": "Pittsburgh", "SEA": "Seattle", "SF": "San Francisco", "TB": "Tampa Bay", "TEN": "Tennessee", "WAS": "Washington"}
# Current franchise name, used for the Opponent filter so relocated/renamed teams group together.
FRANCHISE = {"STL": "LA", "SD": "LAC", "OAK": "LV"}
LOGO = {"ARI": "ari", "ATL": "atl", "BAL": "bal", "CAR": "car", "CHI": "chi", "CIN": "cin", "CLE": "cle", "DAL": "dal",
        "DEN": "den", "DET": "det", "GB": "gb", "HOU": "hou", "IND": "ind", "JAX": "jax", "KC": "kc", "LA": "lar",
        "LAC": "lac", "LV": "lv", "MIA": "mia", "MIN": "min", "NE": "ne", "NO": "no", "NYG": "nyg", "NYJ": "nyj",
        "PHI": "phi", "PIT": "pit", "SEA": "sea", "SF": "sf", "TB": "tb", "TEN": "ten", "WAS": "wsh"}

def nick(team, season):
    if team == "WAS":
        return "Redskins" if season <= 2019 else "Football Team" if season <= 2021 else "Commanders"
    return NICK[team]

def full(team, season):
    return f"{CITY[team]} {nick(team, season)}"

def current_full(team):
    t = FRANCHISE.get(team, team)
    return full(t, 2026)

PLAYOFF_LABEL = {"WC": "AFC Wild Card", "DIV": "AFC Divisional", "CON": "AFC Championship", "SB": "Super Bowl"}
POST_WEEK = {"WC": 1, "DIV": 2, "CON": 3, "SB": 4}

def slug_variants(team, season):
    """NFL.com game-center slug for a team; Washington changed names, so try several."""
    if team != "WAS":
        return [NICK[FRANCHISE.get(team, team)].lower()]
    return ["commanders", "washington", "redskins", "football-team", "washington-football-team"]

# ---- load nflverse ----------------------------------------------------------
FRESH_H = 6   # the schedule and the current season's stats change weekly: refresh copies older than this
games_csv = fetch("https://github.com/nflverse/nfldata/raw/master/data/games.csv", "games.csv", FRESH_H)
all_buf = [r for r in csv.DictReader(open(games_csv, encoding="utf-8")) if "BUF" in (r["home_team"], r["away_team"])]
CURRENT = max(int(r["season"]) for r in all_buf)
rows = [r for r in all_buf if int(r["season"]) >= FIRST_NFLPLUS_SEASON and r["home_score"]]

stats = defaultdict(list)  # game_id -> BUF player rows
for season in sorted({int(r["season"]) for r in rows}):
    p = fetch(f"https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_{season}.csv",
              f"stats_player_week_{season}.csv", FRESH_H if season == CURRENT else None)
    for s in csv.DictReader(open(p, encoding="utf-8")):
        if s["team"] == "BUF":
            stats[s["game_id"]].append(s)

def num(s, k):
    try: return float(s.get(k) or 0)
    except ValueError: return 0.0

def key_players(gid, qb_name):
    ps = stats.get(gid, [])
    out = []
    def add(name):
        if name and name not in out: out.append(name)
    qb = max(ps, key=lambda s: num(s, "attempts"), default=None)
    add(qb["player_display_name"] if qb and num(qb, "attempts") > 0 else qb_name)
    rb = max(ps, key=lambda s: num(s, "rushing_yards"), default=None)
    if rb and num(rb, "rushing_yards") >= 40: add(rb["player_display_name"])
    wr = max(ps, key=lambda s: num(s, "receiving_yards"), default=None)
    if wr and num(wr, "receiving_yards") >= 40: add(wr["player_display_name"])
    for s in sorted(ps, key=lambda s: -(num(s, "passing_tds") + num(s, "rushing_tds") + num(s, "receiving_tds"))):
        if num(s, "rushing_tds") + num(s, "receiving_tds") >= 2: add(s["player_display_name"])
    for s in sorted(ps, key=lambda s: -(num(s, "def_sacks") * 2 + num(s, "def_interceptions") * 2 + num(s, "def_tds") * 3)):
        if num(s, "def_sacks") >= 2 or num(s, "def_interceptions") >= 1 or num(s, "def_tds") >= 1: add(s["player_display_name"])
    return out[:6]

# ---- curated free games -----------------------------------------------------
free = json.load(open(os.path.join(ROOT, "tools", "free_games.json"), encoding="utf-8"))
free_by_date = {g["date"]: g for g in free}

games = []
for g in free:
    g = dict(g)
    g["src"] = "youtube"
    games.append(g)

for r in rows:
    season, home = int(r["season"]), r["home_team"] == "BUF"
    opp = r["away_team"] if home else r["home_team"]
    bills = int(r["home_score"] if home else r["away_score"])
    them = int(r["away_score"] if home else r["home_score"])
    loc = "neutral" if r["location"] == "Neutral" else "home" if home else "away"
    players = key_players(r["game_id"], r["home_qb_name"] if home else r["away_qb_name"])
    gt = r["game_type"]
    label = f"Week {r['week']}" if gt == "REG" else PLAYOFF_LABEL[gt]
    away_t, home_t = r["away_team"], r["home_team"]
    wk = f"reg-{r['week']}" if gt == "REG" else f"post-{POST_WEEK[gt]}"
    slugs = [f"{a}-at-{h}-{season}-{wk}" for a in slug_variants(away_t, season) for h in slug_variants(home_t, season)]
    if r["gameday"] in free_by_date:          # free replay exists: enrich it, no NFL+ card needed
        fg = next(x for x in games if x.get("date") == r["gameday"])
        fg["players"] = list(dict.fromkeys(fg["players"] + players))[:6]
        fg["oppKey"] = opp
        fg["nflGame"] = None
        fg["slugs"] = slugs                   # NFL.com game center = box score link
        continue
    vs = "at" if loc == "away" else "vs."
    title = f"Bills {vs} {nick(opp, season)}"
    if r["stadium"] and loc == "neutral":
        title += f" ({r['stadium']})"
    games.append({
        "src": "nflplus", "date": r["gameday"], "season": season,
        "type": "regular" if gt == "REG" else "superbowl" if gt == "SB" else "playoff",
        "label": label, "loc": loc, "ot": r["overtime"] == "1",
        "title": title, "opp": full(opp, season), "oppShort": nick(opp, season), "oppKey": opp,
        "bills": bills, "them": them, "players": players, "slugs": slugs,
        "logo": LOGO[FRANCHISE.get(opp, opp)],
        "_teams": [away_t, home_t],
    })

# Opponent filter groups by current franchise name.
OLD_FR = {"Houston Oilers": "Tennessee Titans", "Los Angeles Raiders": "Las Vegas Raiders"}
for g in games:
    g["fr"] = current_full(g["oppKey"]) if g.get("oppKey") else OLD_FR.get(g["opp"], g["opp"])

# ---- verify NFL.com game-center links --------------------------------------
def resolve(g):
    for s in g["slugs"]:
        url = f"https://www.nfl.com/games/{s}"
        try:
            req = urllib.request.Request(url, method="GET", headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                if r.status == 200: return url
        except Exception:
            pass
    return None

link_cache_path = os.path.join(ROOT, "tools", "links.json")   # verified NFL.com game pages (kept in the repo)
link_cache = json.load(open(link_cache_path)) if os.path.exists(link_cache_path) else {}
todo = [g for g in games if g.get("slugs") and g["slugs"][0] not in link_cache]
if todo and "--check-links" in sys.argv:
    with cf.ThreadPoolExecutor(8) as ex:
        for g, url in zip(todo, ex.map(resolve, todo)):
            if url: link_cache[g["slugs"][0]] = url       # failures are retried on the next run
    json.dump(dict(sorted(link_cache.items())), open(link_cache_path, "w"), indent=1)
bad = 0
for g in games:
    if g.get("slugs"):
        url = link_cache.get(g["slugs"][0])
        if url is None and g["src"] == "nflplus": bad += 1
        if url or g["src"] == "nflplus":      # free games only get a box-score link once it's verified
            g["url"] = url or f"https://www.nfl.com/games/{g['slugs'][0]}"
        del g["slugs"]

# ---- game summaries (tools/summaries.csv) + official highlight videos -----------
SHEET = os.path.join(ROOT, "tools", "summaries.csv")
HL = os.path.join(ROOT, "tools", "highlights.json")
if os.path.exists(SHEET):
    sheet = [r for r in csv.DictReader(open(SHEET, encoding="utf-8-sig")) if r["Season"]]
    hl = json.load(open(HL, encoding="utf-8")) if os.path.exists(HL) else {}
    RND = {"WC": "AFC Wild Card", "DIV": "AFC Divisional", "AFC": "AFC Championship"}
    ALIAS = {"Washington": {"Football Team", "Redskins", "Commanders"}, "Redskins": {"Redskins"}, "Commanders": {"Commanders"}}
    unmatched = []
    for r in sheet:
        season, week, opp = int(r["Season"]), str(r["Week"]), r["Opponent"]
        label = f"Week {week}" if week.isdigit() else RND.get(week)
        names = ALIAS.get(opp, {opp})
        m = [g for g in games if g["season"] == season and g["oppShort"] in names
             and (g["label"] == label or (week == "SB" and g["type"] == "superbowl"))]
        if not m and r["Result"] == "NC" and r["Era"] == "Allen":
            # Suspended/cancelled game (no final score in the schedule data): add a card for it.
            loc = "home" if r["Home/Away"] == "Home" else "away"
            g = {"src": "nflplus", "date": "", "season": season, "type": "regular", "label": label, "loc": loc, "ot": False,
                 "title": f"Bills {'vs.' if loc == 'home' else 'at'} {opp}", "opp": full(next(k for k, v in NICK.items() if v == opp), season),
                 "oppShort": opp, "bills": int(r["Bills Pts"]), "them": int(r["Opp Pts"]), "players": [], "result": "NC",
                 "logo": LOGO[next(k for k, v in NICK.items() if v == opp)]}
            g["fr"] = g["opp"]
            sched = next((x for x in csv.DictReader(open(games_csv, encoding="utf-8")) if x["season"] == str(season)
                          and x["week"] == week and "BUF" in (x["home_team"], x["away_team"])), None)
            # nflverse drops cancelled games; known details for the 2022 Week 17 game suspended after Damar Hamlin's collapse.
            CANCELLED = {(2022, "17"): {"gameday": "2023-01-02", "home_team": "CIN", "away_team": "BUF",
                                        "home_qb_name": "Joe Burrow", "away_qb_name": "Josh Allen"}}
            sched = sched or CANCELLED.get((season, week))
            if sched:
                g["date"] = sched["gameday"]
                g["players"] = [sched["home_qb_name"] if sched["home_team"] == "BUF" else sched["away_qb_name"]]
                aw, hm = sched["away_team"], sched["home_team"]
                g["url"] = f"https://www.nfl.com/games/{NICK[aw].lower()}-at-{NICK[hm].lower()}-{season}-reg-{week}"
                g["_teams"] = [aw, hm]
            games.append(g); m = [g]
        if len(m) != 1:
            unmatched.append((season, week, opp)); continue
        g = m[0]
        g["summary"] = (r["Summary"] or "").strip()
        if r["Era"] == "Allen": g["allen"] = (r["Allen Line"] or "").strip().strip("-").strip()
        if r.get("QB Line"): g["qb"] = r["QB Line"].strip()
        h = hl.get(f"{season}|{week}|{opp}")
        if h: g["hl"] = {"id": h["id"], "secs": h["secs"]}
    if unmatched: print("summaries.csv rows with no matching game:", unmatched, file=sys.stderr)

# ---- NFL+ replay link (NFL's own "watch replay" sign-in/subscribe link, which redirects to the game) ----
import urllib.parse
def nflplus_link(g):
    m = re.search(r"/games/[^/]*-(\d{4})-(reg|post)-(\d+)$", g["url"])
    away, home = g["_teams"]
    season, kind, n = int(m.group(1)), m.group(2).upper(), m.group(3)
    q = [("redirecturl", g["url"]), ("signinpages", "checkout"), ("signuppages", "checkout,favoriteteam"),
         ("awayTeamAbbr", away), ("awayTeamName", nick(away, season)),
         ("homeTeamAbbr", home), ("homeTeamName", nick(home, season)),
         ("p", "ps-ry-cd-gc"), ("upsellLocation", f"nfl.com:nfl-plus:replay:{season}:{kind} {n}"), ("upsellType", "replay-card")]
    return "https://id.nfl.com/select-subscription?" + urllib.parse.urlencode(q)
for g in games:
    if g.get("url") and g.get("_teams"):
        g["plus"] = nflplus_link(g)
    g.pop("_teams", None)

games.sort(key=lambda g: g["date"])
for g in games:
    g.pop("oppKey", None); g.pop("nflGame", None)

# ---- upcoming Bills games (for the "Next game" card; the page picks the first that hasn't finished) ----
import datetime as dt
def et_to_utc(day, hm):
    """Kickoff in US Eastern time -> UTC ISO string (DST: 2nd Sunday of March to 1st Sunday of November)."""
    d = dt.date.fromisoformat(day)
    def nth_sunday(y, m, n):
        first = dt.date(y, m, 1); return first + dt.timedelta(days=(6 - first.weekday()) % 7 + 7 * (n - 1))
    dst = nth_sunday(d.year, 3, 2) <= d < nth_sunday(d.year, 11, 1)
    h, m = map(int, (hm or "13:00").split(":"))
    return (dt.datetime(d.year, d.month, d.day, h, m) + dt.timedelta(hours=4 if dst else 5)).strftime("%Y-%m-%dT%H:%M:00Z")
upcoming = []
for r in all_buf:
    if r["home_score"] or not r["gameday"]: continue
    season, home = int(r["season"]), r["home_team"] == "BUF"
    opp = r["away_team"] if home else r["home_team"]
    gt = r["game_type"]
    upcoming.append({"kick": et_to_utc(r["gameday"], r["gametime"]), "season": season,
                     "label": f"Week {r['week']}" if gt == "REG" else PLAYOFF_LABEL[gt],
                     "loc": "neutral" if r["location"] == "Neutral" else "home" if home else "away",
                     "opp": full(opp, season), "oppShort": nick(opp, season), "logo": LOGO[FRANCHISE.get(opp, opp)],
                     "stadium": r["stadium"], "timeTbd": not r["gametime"]})
upcoming.sort(key=lambda u: u["kick"])

# ---- game facts for the collections (collections.js) --------------------------
# g["x"]: line = Vegas line from the Bills' side (+3 = favored by 3, -3 = 3-point underdog); temp (°F) and wind (mph)
# for outdoor games; div = division game; to = takeaways (opponent INTs + fumbles lost); down = biggest deficit
# the Bills faced (from play-by-play); atd / ayds = Josh Allen's total touchdowns and passing + rushing yards.
by_date = {r["gameday"]: r for r in all_buf if r["home_score"]}
PBP_FIRST = 1999                                  # first season nflverse has play-by-play / team stats for
deficit_path = os.path.join(ROOT, "tools", "deficits.json")   # game_id -> biggest deficit, so old seasons aren't re-read
deficits = json.load(open(deficit_path, encoding="utf-8")) if os.path.exists(deficit_path) else {}
team_rows = {}                                    # (game_id, team) -> team stats row

def deficits_for(season):
    import gzip
    p = fetch(f"https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{season}.csv.gz",
              f"play_by_play_{season}.csv.gz", FRESH_H if season == CURRENT else None)
    out = {}
    with gzip.open(p, "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if "BUF" not in (r["home_team"], r["away_team"]) or not r["total_home_score"]: continue
            h, a = int(float(r["total_home_score"])), int(float(r["total_away_score"]))
            d = (a - h) if r["home_team"] == "BUF" else (h - a)
            out[r["game_id"]] = max(out.get(r["game_id"], 0), d)
    return out

for season in sorted({int(r["season"]) for r in by_date.values() if int(r["season"]) >= PBP_FIRST}):
    ids = {r["game_id"] for r in by_date.values() if r["season"] == str(season)}
    if season == CURRENT or not ids <= deficits.keys():
        deficits.update(deficits_for(season))
    p = fetch(f"https://github.com/nflverse/nflverse-data/releases/download/stats_team/stats_team_week_{season}.csv",
              f"stats_team_week_{season}.csv", FRESH_H if season == CURRENT else None)
    for s in csv.DictReader(open(p, encoding="utf-8")):
        if s["game_id"] in ids: team_rows[(s["game_id"], s["team"])] = s
json.dump(dict(sorted(deficits.items())), open(deficit_path, "w"), indent=0)

for g in games:
    r = by_date.get(g.get("date"))
    if not r: continue
    home, gid = r["home_team"] == "BUF", r["game_id"]
    opp = r["away_team"] if home else r["home_team"]
    x = {}
    if r["spread_line"]: x["line"] = float(r["spread_line"]) * (1 if home else -1)
    if r["temp"] and r["roof"] in ("outdoors", "open"): x["temp"] = int(r["temp"])
    if r["wind"] and r["roof"] in ("outdoors", "open"): x["wind"] = int(r["wind"])
    if r["div_game"] == "1": x["div"] = 1
    o = team_rows.get((gid, opp))
    if o: x["to"] = int(num(o, "passing_interceptions") + num(o, "fumbles_lost_total"))
    if gid in deficits: x["down"] = deficits[gid]
    allen = next((s for s in stats.get(gid, []) if s["player_display_name"] == "Josh Allen"), None)
    if allen:
        x["atd"] = int(num(allen, "passing_tds") + num(allen, "rushing_tds") + num(allen, "receiving_tds"))
        x["ayds"] = int(num(allen, "passing_yards") + num(allen, "rushing_yards"))
    if x: g["x"] = x

free_n = sum(g["src"] == "youtube" for g in games)
header = ("// GENERATED by tools/build_games.py - edit tools/free_games.json or the script, then rebuild.\n"
          "// src: \"youtube\" = free full game posted by the NFL on YouTube; \"nflplus\" = replay on NFL+ Premium (subscription).\n"
          "// Key players for 2009+ games come from nflverse weekly stats (QB, top rusher/receiver, multi-TD and defensive standouts).\n")
with open(os.path.join(ROOT, "games.js"), "w", encoding="utf-8") as f:
    f.write(header + "window.GAMES = " + json.dumps(games, ensure_ascii=False, indent=1) + ";\n"
            + "window.UPCOMING = " + json.dumps(upcoming, ensure_ascii=False, indent=1) + ";\n")
print(f"{len(games)} games: {free_n} free, {len(games) - free_n} NFL+; unverified links: {bad}", file=sys.stderr)
