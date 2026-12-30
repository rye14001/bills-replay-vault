"""Fill tools/summaries.csv with a summary for every Bills replay that does not have one yet.

Rows already in the CSV are never changed (hand-written summaries win). Missing games are added:
  * Josh Allen era (2018+)   -> Era "Allen"   (Allen Line = his stat line, or "Did not play")
  * 2009-2017 and classics   -> Era "Earlier" (QB Line = Bills starter's stat line)

Summaries for 2009+ games are written by tools/story.py from nflverse play-by-play (win probability finds the
turning play, comebacks and blown leads) plus ESPN's free game summary for context (opponent record, streaks,
clinched spots). No API key is needed. If that fails, the simpler template below (summary()) is used.
Pre-2009 classics (no play-by-play) use the short hand-written notes in CLASSICS below.

Usage:  python tools/make_summaries.py      (then python tools/build_games.py)
"""
import time, csv, gzip, json, os, sys, urllib.request
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", ".cache")
SHEET = os.path.join(ROOT, "tools", "summaries.csv")
COLS = ["Era", "Season", "Week", "Opponent", "Home/Away", "Result", "Bills Pts", "Opp Pts", "Allen Line", "QB Line", "Summary"]
sys.path.insert(0, os.path.join(ROOT, "tools"))
os.makedirs(CACHE, exist_ok=True)
import story                                   # tools/story.py: the win-probability story writer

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

NICK = {"ARI": "Cardinals", "ATL": "Falcons", "BAL": "Ravens", "BUF": "Bills", "CAR": "Panthers", "CHI": "Bears",
        "CIN": "Bengals", "CLE": "Browns", "DAL": "Cowboys", "DEN": "Broncos", "DET": "Lions", "GB": "Packers",
        "HOU": "Texans", "IND": "Colts", "JAX": "Jaguars", "KC": "Chiefs", "LA": "Rams", "STL": "Rams",
        "LAC": "Chargers", "SD": "Chargers", "LV": "Raiders", "OAK": "Raiders", "MIA": "Dolphins", "MIN": "Vikings",
        "NE": "Patriots", "NO": "Saints", "NYG": "Giants", "NYJ": "Jets", "PHI": "Eagles", "PIT": "Steelers",
        "SEA": "Seahawks", "SF": "49ers", "TB": "Buccaneers", "TEN": "Titans", "WAS": "Commanders"}
def nick(t, season):
    if t == "WAS":
        return "Redskins" if season <= 2019 else "Football Team" if season <= 2021 else "Commanders"
    return NICK[t]
WEEK_CODE = {"WC": "WC", "DIV": "DIV", "CON": "AFC", "SB": "SB"}

# ---- pre-2009 classics (no play-by-play in nflverse): short, well-documented notes ----
CLASSICS = {
    "1990-01-06": ("Jim Kelly: 405 yds, 4 TD",
                   "Kelly threw for 405 yds and 4 TD in a back-and-forth shootout; Thurman Thomas caught 13 passes. "
                   "Ronnie Harmon dropped a go-ahead TD in the end zone and Clay Matthews intercepted Kelly in the final seconds."),
    "1991-01-12": ("", "Kelly outdueled Dan Marino in a snowy shootout at Rich Stadium. Buffalo's no-huddle K-Gun offense "
                       "piled up 44 points to send the Bills to the AFC Championship."),
    "1991-01-20": ("", "Buffalo led 41-3 at halftime. Darryl Talley returned an "
                       "interception for a TD as the Bills clinched their first Super Bowl trip."),
    "1991-01-27": ("", "Scott Norwood's 47-yd FG try sailed wide right with 4 sec left. The Giants held the ball for over "
                       "40 minutes and Ottis Anderson won MVP; Bruce Smith sacked Jeff Hostetler for a safety."),
    "1992-09-13": ("Jim Kelly: 403 yds, 3 TD",
                   "First NFL game in which neither team punted. Kelly threw for 403 yds and Steve Young answered with 449; "
                   "the teams combined for more than 1,000 yds of offense."),
    "1993-01-03": ("Frank Reich: 21/34, 289 yds, 4 TD, 1 INT",
                   "Down 35-3 early in the 3rd quarter, backup Frank Reich threw 4 second-half TDs, 3 to Andre Reed. Nate Odomes "
                   "picked off Warren Moon in OT and Steve Christie's 32-yd FG won it, then the biggest comeback in NFL history."),
    "1993-01-31": ("", "Buffalo turned it over a Super Bowl-record nine times. Kelly left hurt in the 2nd quarter and Frank Reich "
                       "finished; Don Beebe chased down Leon Lett to knock away a sure fumble-return TD."),
    "2000-01-08": ("", "Steve Christie's FG put Buffalo up 16-15 with 16 sec left. On the kickoff, Frank Wycheck's cross-field "
                       "lateral to Kevin Dyson went 75 yds for the winning TD: the Music City Miracle. Rob Johnson started over Doug Flutie."),
}
# Extra context the data can't know, appended to a generated summary (keyed by game date).
NOTES = {
    "2011-09-25": "Ended a 15-game losing streak to New England.",
    "2017-12-10": "Played in a lake-effect blizzard at New Era Field.",
}

# ---- load data -------------------------------------------------------------------------------------
FRESH_H = 6
games_csv = fetch("https://github.com/nflverse/nfldata/raw/master/data/games.csv", "games.csv", FRESH_H)
all_buf = [r for r in csv.DictReader(open(games_csv, encoding="utf-8")) if "BUF" in (r["home_team"], r["away_team"])]
CURRENT = max(int(r["season"]) for r in all_buf)
sched = [r for r in all_buf if r["home_score"]]
sched.sort(key=lambda r: r["gameday"])

names, stats = {}, defaultdict(list)            # player_id -> display name; game_id -> stat rows (both teams)
def load_stats(season):
    p = fetch(f"https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_{season}.csv",
              f"stats_player_week_{season}.csv", FRESH_H if season == CURRENT else None)
    for s in csv.DictReader(open(p, encoding="utf-8")):
        names[s["player_id"]] = s["player_display_name"]
        if "BUF" in (s["team"], s["opponent_team"]): stats[s["game_id"]].append(s)

pbp = defaultdict(list)
def load_pbp(season):
    p = fetch(f"https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{season}.csv.gz",
              f"play_by_play_{season}.csv.gz", FRESH_H if season == CURRENT else None)
    with gzip.open(p, "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if "BUF" in (r["home_team"], r["away_team"]): pbp[r["game_id"]].append(r)

def n(s, k):
    try: return float(s.get(k) or 0)
    except ValueError: return 0.0
def last(name): return name.split()[-1] if name else ""
def poss(name): return name + ("'" if name.endswith("s") else "'s")
def an(k): return "an" if str(k).startswith("8") or k in (11, 18) else "a"

# ---- the summary writer ------------------------------------------------------------------------------
def player(row, key):
    pid = row.get(f"{key}_player_id")
    return names.get(pid) or row.get(f"{key}_player_name") or ""

def describe(r):
    """Plain-words description of a scoring play."""
    yds = int(n(r, "yards_gained"))
    if r["field_goal_result"] == "made":
        return f"{poss(player(r, 'kicker'))} {int(n(r, 'kick_distance'))}-yd FG"
    if r["safety"] == "1":
        return "a safety"
    if r["pass_touchdown"] == "1":
        rec = player(r, "receiver")
        return f"{poss(last(player(r, 'passer')))} {yds}-yd TD pass to {rec}" if yds > 1 else f"{poss(last(player(r, 'passer')))} TD pass to {rec}"
    if r["rush_touchdown"] == "1":
        return f"{poss(player(r, 'rusher'))} {yds}-yd TD run" if yds > 1 else f"a {player(r, 'rusher')} TD plunge"
    if r["return_touchdown"] == "1" or r["touchdown"] == "1":
        kind = ("interception" if r["interception"] == "1" else "fumble" if r["fumble"] == "1" else
                "punt" if r["play_type"] == "punt" else "kickoff" if r["play_type"] == "kickoff" else "")
        who = names.get(r.get("td_player_id")) or r.get("td_player_name") or "a"
        ry = int(n(r, "return_yards"))
        return f"{poss(who)} {ry}-yd {kind} return TD".replace("  ", " ") if ry > 1 else f"{poss(who)} {kind} return TD".replace("  ", " ")
    return "a late score"

def clock(r):
    t = r.get("time") or ""
    m, _, s = t.partition(":")
    return f"{int(m)}:{s}" if m.isdigit() else t

def qb_line(rows, name_too):
    qbs = sorted((s for s in rows if s["team"] == "BUF" and n(s, "attempts") > 0), key=lambda s: -n(s, "attempts"))
    if not qbs: return "", None
    q = qbs[0]
    line = f"{int(n(q, 'completions'))}/{int(n(q, 'attempts'))}, {int(n(q, 'passing_yards'))} yds, {int(n(q, 'passing_tds'))} TD, {int(n(q, 'passing_interceptions'))} INT"
    extra = []
    ry, rt = int(n(q, "rushing_yards")), int(n(q, "rushing_tds"))
    if ry >= 25: extra.append(f"{ry} rush yds" + (f", {rt} TD" if rt > 1 else ", TD" if rt else ""))
    elif rt: extra.append("rush TD" if rt == 1 else f"{rt} rush TD")
    if extra: line += "; " + "; ".join(extra)
    if len(qbs) > 1 and n(qbs[1], "attempts") >= 8:
        line += f" ({last(qbs[1]['player_display_name'])} also played)"
    return (f"{q['player_display_name']}: {line}" if name_too else line), q

def summary(g, prev_record):
    gid, home = g["game_id"], g["home_team"] == "BUF"
    opp = g["away_team"] if home else g["home_team"]
    season = int(g["season"])
    on = nick(opp, season)
    bills = int(g["home_score"] if home else g["away_score"]); them = int(g["away_score"] if home else g["home_score"])
    won, tied = bills > them, bills == them
    plays = pbp.get(gid, [])
    rows = stats.get(gid, [])
    parts = []

    # -- game flow from the score after every play --
    flow, prev, half = [], (0, 0), None
    for r in plays:
        try: h, a = int(float(r["total_home_score"])), int(float(r["total_away_score"]))
        except ValueError: continue
        b, o = (h, a) if home else (a, h)
        if r["qtr"] and int(r["qtr"]) <= 2: half = (b, o)
        if (b, o) != prev:
            flow.append((r, b, o)); prev = (b, o)
    max_def = max([o - b for _, b, o in flow] + [0])
    max_lead = max([b - o for _, b, o in flow] + [0])
    def_score = next(((b, o) for _, b, o in flow if o - b == max_def), None)
    # the score that put the winner ahead for good
    decisive = None
    if not tied and flow:
        for i in range(len(flow) - 1, -1, -1):
            _, b, o = flow[i]
            lead_now = (b > o) if won else (o > b)
            pb, po = (flow[i - 1][1], flow[i - 1][2]) if i else (0, 0)
            lead_before = (pb > po) if won else (po > pb)
            if lead_now and not lead_before:
                decisive = flow[i][0]
                # a PAT/2pt row only finishes the TD: describe the TD itself
                if decisive["play_type"] in ("extra_point",) or decisive.get("two_point_conv_result"):
                    decisive = next((x for x, _, _ in reversed(flow[:i]) if x["touchdown"] == "1"), decisive)
                break
    late = decisive is not None and (decisive["qtr"] == "5" or (decisive["qtr"] == "4" and n(decisive, "game_seconds_remaining") <= 150))
    ot = any(r["qtr"] == "5" for r in plays)
    if late:
        when = "in overtime" if decisive["qtr"] == "5" else f"with {clock(decisive)} left"
        what = describe(decisive)
        parts.append(f"{what[0].upper()}{what[1:]} {when} {'won it' if won else f'beat Buffalo'}.")
        if won and max_def >= 10: parts[-1] = parts[-1][:-1] + f", capping a comeback from {def_score[1]}-{def_score[0]} down."
        if not won and max_lead >= 10: parts[-1] = parts[-1][:-1] + f" after the Bills led by {max_lead}."
    elif won and max_def >= 10:
        parts.append(f"Rallied from {def_score[1]}-{def_score[0]} down to win{' in OT' if ot else ''}.")
    elif not won and not tied and max_lead >= 10:
        parts.append(f"Blew {an(max_lead)} {max_lead}-point lead.")
    elif half:
        hb, ho = half
        margin = abs(bills - them)
        if won and margin >= 17 and hb - ho >= 14: parts.append(f"Led {hb}-{ho} at half and rolled.")
        elif won and margin >= 17 and hb > ho: parts.append(f"Led {hb}-{ho} at half and pulled away.")
        elif not won and not tied and margin >= 17 and ho - hb >= 14: parts.append(f"Trailed {ho}-{hb} at half and never threatened.")
        elif not won and not tied and margin >= 17 and ho > hb: parts.append(f"Trailed {ho}-{hb} at half before the {on} pulled away.")
        elif not won and not tied and margin >= 17 and hb >= ho:
            parts.append(f"{'Led' if hb > ho else 'Tied'} {hb}-{ho} at half, then the {on} took over.")
        elif decisive is not None:
            q = {"1": "1st", "2": "2nd", "3": "3rd", "4": "4th"}.get(decisive["qtr"], "")
            who = "Buffalo" if won else ("the " + on)
            what = describe(decisive)
            parts.append(f"{what[0].upper()}{what[1:]} in the {q} quarter put {who} ahead for good.")
        elif tied:
            parts.append(f"Ended in a {bills}-{them} tie.")

    # -- Bills standouts --
    bf = [s for s in rows if s["team"] == "BUF"]
    star = []
    rb = max(bf, key=lambda s: n(s, "rushing_yards"), default=None)
    if rb and n(rb, "rushing_yards") >= 80 and n(rb, "attempts") == 0:
        t = int(n(rb, "rushing_tds")); star.append(f"{last(rb['player_display_name'])} {int(n(rb, 'rushing_yards'))} rush yds" + (f", {t} TD" if t > 1 else ", TD" if t else ""))
    wr = max(bf, key=lambda s: n(s, "receiving_yards"), default=None)
    if wr and n(wr, "receiving_yards") >= 80 and star and wr is rb:
        star[-1] += f"; {int(n(wr, 'receptions'))}-{int(n(wr, 'receiving_yards'))} rec"
    elif wr and n(wr, "receiving_yards") >= 80:
        t = int(n(wr, "receiving_tds")); star.append(f"{last(wr['player_display_name'])} {int(n(wr, 'receptions'))}-{int(n(wr, 'receiving_yards'))}" + (f", {t} TD" if t > 1 else ", TD" if t else ""))
    for s in bf:
        if s in (rb, wr): continue
        if n(s, "rushing_tds") + n(s, "receiving_tds") >= 2 and n(s, "attempts") == 0:
            star.append(f"{last(s['player_display_name'])} {int(n(s, 'rushing_tds') + n(s, 'receiving_tds'))} TD")
    d = []
    for s in sorted(bf, key=lambda s: -(n(s, "def_sacks") + n(s, "def_interceptions") * 1.5 + n(s, "def_tds") * 3)):
        bits = []
        if n(s, "def_sacks") >= 2: bits.append(f"{n(s, 'def_sacks'):g} sacks")
        if n(s, "def_interceptions") >= 1: bits.append("INT" if n(s, "def_interceptions") == 1 else f"{int(n(s, 'def_interceptions'))} INT")
        if n(s, "def_tds") >= 1: bits.append("TD")
        if n(s, "special_teams_tds") >= 1: bits.append("return TD")
        if bits: d.append(f"{last(s['player_display_name'])} " + ", ".join(bits))
    line = "; ".join(star + d[:2])
    if line: parts.append(line + ".")

    # -- opposing star --
    of = [s for s in rows if s["team"] == opp]
    oq = max(of, key=lambda s: n(s, "passing_yards"), default=None)
    orb = max(of, key=lambda s: n(s, "rushing_yards"), default=None)
    if oq and n(oq, "passing_yards") >= 300:
        parts.append(f"{oq['player_display_name']} threw for {int(n(oq, 'passing_yards'))}.")
    elif orb and n(orb, "rushing_yards") >= 130:
        parts.append(f"{orb['player_display_name']} ran for {int(n(orb, 'rushing_yards'))}.")

    # -- record / stakes --
    if g["game_type"] == "REG":
        w, l, t = prev_record
        rec = f"{w}-{l}" + (f"-{t}" if t else "")
        parts.append(f"{'Moved to' if won else 'Fell to' if not tied else 'Now'} {rec}.")
    elif not won:
        parts.append("Season over.")
    if g["gameday"] in NOTES: parts.append(NOTES[g["gameday"]])
    return " ".join(parts)

# ---- what is already in the CSV ----------------------------------------------------------------------
existing = [r for r in csv.DictReader(open(SHEET, encoding="utf-8-sig")) if r["Season"]] if os.path.exists(SHEET) else []
WAS_ALIAS = {"Washington": "WAS", "Football Team": "WAS", "Redskins": "WAS", "Commanders": "WAS"}
have = {(int(r["Season"]), r["Week"], WAS_ALIAS.get(r["Opponent"], r["Opponent"])) for r in existing}

# ---- build rows for every missing game ----------------------------------------------------------------
record = defaultdict(lambda: [0, 0, 0])
add_allen, add_early = [], []
free = json.load(open(os.path.join(ROOT, "tools", "free_games.json"), encoding="utf-8"))
need_seasons = sorted({int(r["season"]) for r in sched if int(r["season"]) >= 2009})
loaded = set()
for g in sched:
    season = int(g["season"])
    home = g["home_team"] == "BUF"
    opp = g["away_team"] if home else g["home_team"]
    bills = int(g["home_score"] if home else g["away_score"]); them = int(g["away_score"] if home else g["home_score"])
    res = "W" if bills > them else "L" if bills < them else "T"
    if g["game_type"] == "REG":
        record[season][0 if res == "W" else 1 if res == "L" else 2] += 1
    if season < 2009: continue
    week = g["week"] if g["game_type"] == "REG" else WEEK_CODE[g["game_type"]]
    key = (season, week, WAS_ALIAS.get(nick(opp, season), nick(opp, season)))
    if key in have: continue
    if season not in loaded:
        load_stats(season); load_pbp(season); loaded.add(season)
    if not pbp.get(g["game_id"]) or not any(s["team"] == "BUF" for s in stats.get(g["game_id"], [])):
        print("waiting for play-by-play/stats:", g["gameday"], g["away_team"], "at", g["home_team"], file=sys.stderr)
        continue                                   # nflverse posts these the morning after; next run picks it up
    text = ""
    try:                                                  # story from win probability + ESPN context (tools/story.py)
        espn = None
        if g.get("espn"):
            try:
                ep = fetch(f"https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event={g['espn']}",
                           f"espn_{g['espn']}.json", FRESH_H if season == CURRENT else None)
                espn = json.load(open(ep, encoding="utf-8"))
            except Exception as e:                        # ESPN is optional context: carry on without it
                print("no ESPN summary for", g["gameday"], e, file=sys.stderr)
        text = story.story_summary(g, pbp.get(g["game_id"], []), stats.get(g["game_id"], []), names, nick, espn)
    except Exception as e:
        print("story writer failed for", g["gameday"], repr(e), file=sys.stderr)
    text = text or summary(g, record[season])
    ha = "Neutral" if g["location"] == "Neutral" else "Home" if home else "Away"
    qb, q = qb_line(stats.get(g["game_id"], []), name_too=season < 2018)
    if season >= 2018:
        if q is None or q["player_display_name"] != "Josh Allen":
            allen = "Did not play" if not any(s["player_display_name"] == "Josh Allen" for s in stats.get(g["game_id"], [])) else qb
            other, _ = qb_line(stats.get(g["game_id"], []), name_too=True)
            text = f"{other.split(':')[0]} started. " + text if allen == "Did not play" else text
        else:
            allen = qb
        add_allen.append([season, week, nick(opp, season), ha, res, bills, them, allen, text])
    else:
        add_early.append([season, week, nick(opp, season), ha, res, bills, them, qb, text])

# pre-2009 classics from the free YouTube list
for f in free:
    if f["date"] not in CLASSICS: continue
    lab = f["label"]
    week = (lab.split()[1] if lab.startswith("Week") else "WC" if "Wild" in lab else "DIV" if "Divisional" in lab
            else "AFC" if "Championship" in lab else "SB")
    key = (f["season"], week, f["oppShort"])
    if key in have: continue
    qb, text = CLASSICS[f["date"]]
    res = "W" if f["bills"] > f["them"] else "L" if f["bills"] < f["them"] else "T"
    add_early.append([f["season"], week, f["oppShort"], f["loc"].title(), res, f["bills"], f["them"], qb, text])

# ---- write: newest season first, weeks in order; Allen era before earlier games -----------------------
ORDER = {"WC": 50, "DIV": 51, "AFC": 52, "SB": 53}
def as_row(era, r):
    line = {"Allen Line": r[7]} if era == "Allen" else {"QB Line": r[7]}
    return {"Era": era, "Season": r[0], "Week": r[1], "Opponent": r[2], "Home/Away": r[3], "Result": r[4],
            "Bills Pts": r[5], "Opp Pts": r[6], **line, "Summary": r[8]}
def sort_key(r):
    w = str(r["Week"])
    return (r["Era"] != "Allen", -int(r["Season"]), ORDER.get(w, int(w) if w.isdigit() else 0))
if add_allen or add_early:
    rows = existing + [as_row("Allen", r) for r in add_allen] + [as_row("Earlier", r) for r in add_early]
    rows.sort(key=sort_key)
    with open(SHEET, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, COLS, restval=""); w.writeheader(); w.writerows(rows)
print(f"added {len(add_allen)} Allen-era rows, {len(add_early)} earlier rows", file=sys.stderr)
for r in (add_allen + add_early)[:400]:
    print(r[0], r[1], r[2], r[4], f"{r[5]}-{r[6]}", "|", r[7], "|", r[8])
