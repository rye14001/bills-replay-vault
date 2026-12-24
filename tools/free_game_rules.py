"""Rules for spotting a free, official Bills full-game replay on the NFL's YouTube channel.

is_full_game(channel, secs, title)  -> (ok, reason)    channel, length and title checks
match_game(title, schedule)         -> dict            season / week / opponent read from the title,
                                                       plus the one Bills game in the schedule it names
"""
import re

NFL_CHANNEL = "UCDVYQ4Zhbm3S2dlz7P1GBDg"   # youtube.com/@NFL
MIN_SECS = 90 * 60                         # every real full game posted so far runs 1h46m+

# Words that mark a cut-down or a show about a game rather than the game itself.
NOT_FULL = re.compile(r"\b(" + "|".join([
    "condensed", "highlights?", "every (play|snap|touchdown|td)", "mini", "recap", "in under", r"in \d+ minutes?",
    "minutes", "top \\d+", "best", "worst", "film", "breakdown", "mic'?d", "miked", "sound fx", "inside the nfl",
    "a football life", "power rankings", "podcast", "show", "preview", "predictions?", "reactions?",
    "press conference", "presser", "draft", "combine", "madden", "fantasy", "all-?22", "game pass", "red ?zone",
    "live", "watch party", "simulation"]) + r")\b", re.I)
FULL_MARK = re.compile(r"\bfull games?\b|\bthrowback game of the week\b", re.I)
BILLS = re.compile(r"\bbuffalo\b|\bbills\b", re.I)   # not "bill": Bill Cowher, Bill Belichick

# Opponent nicknames (incl. old names) -> nflverse team code used in the schedule for that era.
TEAMS = {"cardinals": "ARI", "falcons": "ATL", "ravens": "BAL", "panthers": "CAR", "bears": "CHI", "bengals": "CIN",
         "browns": "CLE", "cowboys": "DAL", "broncos": "DEN", "lions": "DET", "packers": "GB", "texans": "HOU",
         "colts": "IND", "jaguars": "JAX", "chiefs": "KC", "rams": "LA", "chargers": "LAC", "raiders": "LV",
         "dolphins": "MIA", "vikings": "MIN", "patriots": "NE", "saints": "NO", "giants": "NYG", "jets": "NYJ",
         "eagles": "PHI", "steelers": "PIT", "seahawks": "SEA", "49ers": "SF", "niners": "SF", "buccaneers": "TB",
         "bucs": "TB", "titans": "TEN", "oilers": "TEN", "commanders": "WAS", "redskins": "WAS",
         "football team": "WAS"}
SAME_FRANCHISE = {"LA": {"LA", "STL"}, "LAC": {"LAC", "SD"}, "LV": {"LV", "OAK"}}
ROUNDS = [("WC", re.compile(r"wild[ -]?card", re.I)), ("DIV", re.compile(r"divisional", re.I)),
          ("CON", re.compile(r"(afc|conference) championship|afc title", re.I)), ("SB", re.compile(r"super bowl", re.I))]
ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50}

def roman(s):
    total, prev = 0, 0
    for ch in reversed(s.upper()):
        v = ROMAN[ch]; total = total - v if v < prev else total + v; prev = max(prev, v)
    return total

def is_full_game(channel, secs, title):
    t = title.lower()
    if channel not in (NFL_CHANNEL, "@NFL"): return False, "not the NFL channel"
    if not BILLS.search(title): return False, "no Bills in title"
    if not FULL_MARK.search(title): return False, "title doesn't say full game"
    bad = NOT_FULL.search(title)
    if bad: return False, f"title has '{bad.group(0)}'"
    if secs < MIN_SECS: return False, f"only {secs // 60} min"
    return True, "ok"

def match_game(title, schedule):
    """Read season/week/opponent from the title and find the one Bills game they describe.

    schedule: nflverse games.csv rows (dicts). Returns {"season", "week", "opp", "game"} where game is the
    matched row or None, plus "why" when it could not be matched to exactly one game.
    """
    t = title.lower()
    opps = {code for name, code in TEAMS.items() if re.search(rf"\b{re.escape(name)}\b", t)}
    out = {"season": None, "week": None, "opp": None, "game": None, "why": ""}
    if len(opps) != 1:
        out["why"] = "opponent unclear" if opps else "no opponent in title"; return out
    out["opp"] = opp = opps.pop()
    sb = re.search(r"super bowl ([ivxl]+)\b", t)
    years = [int(y) for y in re.findall(r"\b(19[6-9]\d|20[0-4]\d)\b", t)]
    if sb: out["season"] = 1965 + roman(sb.group(1))
    elif len(set(years)) == 1: out["season"] = years[0]
    wk = re.search(r"\bweek (\d{1,2})\b", t)
    if wk: out["week"] = wk.group(1)
    else: out["week"] = next((code for code, rx in ROUNDS if rx.search(title)), None)
    if not out["season"]: out["why"] = "no single season in title"; return out
    if not out["week"]: out["why"] = "no week or round in title"; return out
    teams = SAME_FRANCHISE.get(opp, {opp})
    hits = [r for r in schedule if int(r["season"]) == out["season"] and "BUF" in (r["home_team"], r["away_team"])
            and ({r["home_team"], r["away_team"]} - {"BUF"}) & teams
            and (r["week"] == out["week"] if out["week"].isdigit() else r["game_type"] == out["week"])]
    if len(hits) == 1: out["game"] = hits[0]
    else: out["why"] = "no schedule data for that season" if not any(int(r["season"]) == out["season"] for r in schedule) \
        else f"{len(hits)} schedule matches"
    return out

# ---- display names (era-aware, so 1990s classics read "Houston Oilers", "Los Angeles Raiders") ----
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

def nick(code, season):
    if code == "WAS": return "Redskins" if season <= 2019 else "Football Team" if season <= 2021 else "Commanders"
    if code == "TEN" and season <= 1998: return "Oilers"
    return NICK[code]

def full(code, season):
    city = CITY[code]
    if code == "TEN" and season <= 1996: city = "Houston"
    elif code in ("LV", "OAK"): city = "Los Angeles" if 1982 <= season <= 1994 else "Oakland" if season <= 2019 else "Las Vegas"
    elif code in ("LA", "STL"): city = "St. Louis" if 1995 <= season <= 2015 else "Los Angeles"
    elif code in ("LAC", "SD"): city = "San Diego" if season <= 2016 else "Los Angeles"
    elif code == "IND" and season <= 1983: city = "Baltimore"
    elif code == "NE" and season <= 1970: city = "Boston"
    elif code == "ARI": city = "St. Louis" if season <= 1987 else "Phoenix" if season <= 1993 else "Arizona"
    return f"{city} {nick(code, season)}"
