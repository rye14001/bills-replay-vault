"""Write a game summary that tells the story of a Bills game, from data only (no AI service, no API key).

  * nflverse play-by-play win probability finds the story: the play that swung the game most, how far the
    winner came back (lowest win chance), or how much the loser let slip (highest win chance).
  * The play itself is described from the play-by-play fields (players, yards, clock).
  * ESPN's free game summary adds context the play-by-play can't know: the opponent's record and short facts
    from the game recap (streaks ended, clinched spots, first winning season in N years). Only facts that
    match strict patterns are used, rewritten in our own words; nothing from the recap is copied.

Used by make_summaries.py for new games. Returns "" when the play-by-play has no win probability, so the
caller can fall back to its simpler summary.
"""
import re

WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen "
                                    "fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}
ORD = {"1": "1st", "2": "2nd", "3": "3rd", "4": "4th"}


def _n(r, k):
    try: return float(r.get(k) or 0)
    except ValueError: return 0.0


def _last(name): return name.split()[-1] if name else ""
def _poss(name): return name + ("'" if name.endswith("s") else "'s")


class Game:
    def __init__(self, g, plays, rows, names, nick):
        self.g, self.plays, self.rows, self.names = g, plays, rows, names
        self.home = g["home_team"] == "BUF"
        self.opp = g["away_team"] if self.home else g["home_team"]
        self.on = nick(self.opp, int(g["season"]))
        self.bills = int(g["home_score"] if self.home else g["away_score"])
        self.them = int(g["away_score"] if self.home else g["home_score"])
        self.won, self.tied = self.bills > self.them, self.bills == self.them

    # ---- names: full name from the stats file (player id), else the play-by-play's "J.Smith" ----
    def who(self, r, key):
        pid = r.get(f"{key}_player_id")
        return self.names.get(pid) or r.get(f"{key}_player_name") or ""

    def bwp(self, r):
        """Bills' win chance after this play (0-1), or None."""
        v = r.get("home_wp_post" if self.home else "away_wp_post")
        try: return float(v)
        except (TypeError, ValueError): return None

    def bwpa(self, r):
        """How much this play moved the Bills' win chance."""
        try: w = float(r["wpa"])
        except (KeyError, TypeError, ValueError): return 0.0
        return w if r.get("posteam") == "BUF" else -w


def when(r):
    q, t = r.get("qtr", ""), r.get("time", "") or ""
    m, _, s = t.partition(":")
    clock = f"{int(m)}:{s}" if m.isdigit() else t
    if q == "5": return "in OT"
    if q == "4": return f"with {clock} left" if clock != "0:00" else "at the gun"
    return f"in the {ORD.get(q, q)}"


def describe(G, r):
    """A plain sentence fragment for one play, from its fields. '' when the play isn't worth naming."""
    yds = int(_n(r, "yards_gained"))
    pt = r.get("play_type", "")
    passer, rusher, rec = G.who(r, "passer"), G.who(r, "rusher"), G.who(r, "receiver")
    if r.get("interception") == "1":
        pick = G.who(r, "interception")
        ret = int(_n(r, "return_yards"))
        s = f"{pick} picked off {_last(passer)}"
        if r.get("return_touchdown") == "1": s += f" and returned it {ret} yds for a TD" if ret > 1 else " for a TD"
        return s
    if r.get("fumble_lost") == "1":
        lost, rec_by = G.who(r, "fumbled_1"), G.who(r, "fumble_recovery_1")
        forced = G.who(r, "forced_fumble_player_1")
        if r.get("sack") == "1" and forced: s = f"{forced} strip-sacked {_last(passer)}"
        elif forced: s = f"{forced} forced a fumble by {lost}" if lost else f"{forced} forced a fumble"
        else: s = f"{lost} fumbled" if lost else "a fumble"
        if r.get("return_touchdown") == "1" and rec_by: s += f" and {rec_by} ran it in for a TD"
        elif rec_by and rec_by != forced: s += f", recovered by {rec_by}"
        return s
    if pt == "field_goal":
        k, d = G.who(r, "kicker"), int(_n(r, "kick_distance"))
        res = r.get("field_goal_result")
        return (f"{_poss(k)} {d}-yd FG" if res == "made" else
                f"{_poss(k)} {d}-yd FG try was blocked" if res == "blocked" else f"{k} missed from {d}")
    if r.get("fourth_down_failed") == "1":
        if pt == "pass": return f"{_poss(_last(passer))} 4th-down pass" + (f" to {rec}" if rec else "") + " fell short"
        if pt == "run": return f"{rusher} was stopped on 4th down"
    if r.get("safety") == "1": return "a safety"
    if r.get("return_touchdown") == "1" or (r.get("touchdown") == "1" and pt in ("punt", "kickoff")):
        who = G.names.get(r.get("td_player_id")) or r.get("td_player_name") or ""
        kind = "punt" if pt == "punt" else "kickoff" if pt == "kickoff" else ""
        ret = int(_n(r, "return_yards"))
        return f"{_poss(who)} {ret}-yd {kind} return TD".replace("  ", " ")
    if pt == "pass" and rec and yds:
        td = r.get("pass_touchdown") == "1"
        return f"{_poss(_last(passer))} {yds}-yd {'TD pass' if td else 'pass'} to {rec}" if yds > 1 or not td else f"{_poss(_last(passer))} TD pass to {rec}"
    if pt == "run" and rusher and yds:
        td = r.get("rush_touchdown") == "1"
        return f"{_poss(rusher)} {yds}-yd {'TD run' if td else 'run'}" if yds > 1 or not td else f"{rusher}'s 1-yd TD plunge"
    if r.get("sack") == "1":
        s = G.who(r, "sack") or G.who(r, "half_sack_1")
        return f"{s} sacked {_last(passer)}" if s else ""
    return ""


def score_after(G, r):
    h, a = int(_n(r, "total_home_score")), int(_n(r, "total_away_score"))
    return (h, a) if G.home else (a, h)


def espn_notes(G, espn):
    """Short context facts from ESPN's game summary, in our own words. [] when nothing matches safely."""
    if not espn: return []
    notes = []
    # opponent record (ESPN shows each team's record after the game)
    try:
        comp = espn["header"]["competitions"][0]
        opp = next(c for c in comp["competitors"] if c["team"]["abbreviation"] not in ("BUF",))
        rec = next(x["summary"] for x in opp.get("record", []) if x.get("type") == "total")
        w, l = (int(x) for x in rec.split("-")[:2])
        if G.won and w + l >= 6 and w / (w + l) >= 0.75: notes.append(f"Beat the {rec} {G.on}.")
        if G.won and l == 1 and w >= 4: notes[-1:] = [f"Handed the {G.on} their first loss."] if notes else [f"Handed the {G.on} their first loss."]
    except (KeyError, StopIteration, ValueError, IndexError):
        pass
    story = re.sub(r"<[^>]+>|\s+", " ", (espn.get("article") or {}).get("story", ""))
    sentences = [x for x in re.split(r"(?<=[.!?])\s+", story) if '"' not in x]
    num = lambda w: w if w.isdigit() else str(WORDS.get(w.lower(), w))
    BILLS = r"\b(?:The Bills|the Bills|Bills|Buffalo)\b(?: \(\d+-\d+(?:-\d)?\))?,?(?: who [^,]{0,40},)?"
    try:
        oc = next(c for c in espn["header"]["competitions"][0]["competitors"] if c["team"]["abbreviation"] != "BUF")["team"]
        OPP = r"\b(?:" + "|".join(re.escape(x) for x in {oc.get("location", ""), oc.get("name", ""), oc.get("shortDisplayName", "")} if x) + r")\b"
    except (KeyError, StopIteration, IndexError):
        OPP = None
    for x in sentences:
        m = re.search(BILLS + r" (?:\w+ ){0,2}?(?:snapped|ended|stopped|broke) (?:a|an|its|their) (\w+)-game (home |road )?(?:(losing|winning) )?(?:streak|skid)", x)
        if m:
            kind = m.group(3) or "losing"
            if G.won == (kind == "losing"):
                notes.append(f"Ended a {num(m.group(1))}-game {(m.group(2) or '')}{kind} streak."); continue
        m = re.search(BILLS + r" (?:\w+ ){0,2}?ended a streak of (\w+) (?:consecutive|straight) (home |road )?(losses|defeats)", x)
        if m and G.won:
            notes.append(f"Ended a {num(m.group(1))}-game {(m.group(2) or '')}losing streak."); continue
        m = re.search(BILLS + r"[^.]{0,60}?\bfirst winning (?:season|record) in (\w+) (?:seasons|years)", x)
        if m: notes.append(f"Clinched the first winning season in {num(m.group(1))} years."); continue
        m = re.search(BILLS + r" (?:\w+ ){0,2}?clinched (?:the |a |their )?(AFC East(?: title)?|(?:AFC )?(?:playoff|wild-card) (?:spot|berth))", x)
        if m: notes.append(f"Clinched {'the ' if m.group(1).startswith('AFC East') else 'a '}{m.group(1)}."); continue
        if OPP and G.won:
            m = (re.search(r"end\w* " + OPP + r"'s? (home |road )?winning streak at (\w+) games", x) or
                 re.search(OPP + r"[^.]{0,40}?had (?:a|an|its|their) (home |road )?(\w+)-game winning streak snapped", x))
            if m:
                g1, g2 = m.group(1), m.group(2)
                notes.append(f"Ended the {G.on}' {num(g2)}-game {(g1 or '')}winning streak."); continue
    seen, out = set(), []
    for x in notes:
        if x not in seen: seen.add(x); out.append(x)
    return out[:2]


def opener(G, plays):
    """'SNF.', 'Snow.' style fragment from the time slot and the play-by-play weather text."""
    g = G.g
    wd, gt = g.get("weekday", ""), g.get("gametime", "")
    slot = ("Thanksgiving." if wd == "Thursday" and g.get("gameday", "")[5:7] == "11" and gt < "20:00" else
            "TNF." if wd == "Thursday" else "MNF." if wd == "Monday" else
            "SNF." if wd == "Sunday" and gt >= "20:00" else "")
    w = (plays[0].get("weather") or "").lower() if plays else ""
    roof = g.get("roof", "")
    sky = "" if roof in ("dome", "closed") else ("Snow." if "snow" in w else "Rain." if re.search(r"\brain|shower", w) else "")
    return " ".join(x for x in (slot, sky) if x)


def standouts(G):
    bf = [s for s in G.rows if s["team"] == "BUF"]
    out = []
    rb = max(bf, key=lambda s: _n(s, "rushing_yards"), default=None)
    if rb and _n(rb, "rushing_yards") >= 90 and _n(rb, "attempts") < 5:
        t = int(_n(rb, "rushing_tds")); out.append(f"{_last(rb['player_display_name'])} {int(_n(rb, 'rushing_yards'))} rush yds" + (f", {t} TD" if t > 1 else ", TD" if t else ""))
    wr = max(bf, key=lambda s: _n(s, "receiving_yards"), default=None)
    if wr and _n(wr, "receiving_yards") >= 90 and wr is not rb:
        t = int(_n(wr, "receiving_tds")); out.append(f"{_last(wr['player_display_name'])} {int(_n(wr, 'receptions'))}-{int(_n(wr, 'receiving_yards'))}" + (f", {t} TD" if t > 1 else ", TD" if t else ""))
    for s in sorted(bf, key=lambda s: -(_n(s, "def_sacks") + _n(s, "def_interceptions") * 1.5)):
        if _n(s, "def_sacks") >= 2: out.append(f"{_last(s['player_display_name'])} {_n(s, 'def_sacks'):g} sacks"); break
        if _n(s, "def_interceptions") >= 2: out.append(f"{_last(s['player_display_name'])} {int(_n(s, 'def_interceptions'))} INTs"); break
    of = [s for s in G.rows if s["team"] == G.opp]
    oq = max(of, key=lambda s: _n(s, "passing_yards"), default=None)
    orb = max(of, key=lambda s: _n(s, "rushing_yards"), default=None)
    opp_star = (f"{oq['player_display_name']} threw for {int(_n(oq, 'passing_yards'))}." if oq and _n(oq, "passing_yards") >= 300 else
                f"{orb['player_display_name']} ran for {int(_n(orb, 'rushing_yards'))}." if orb and _n(orb, "rushing_yards") >= 130 else "")
    return ("; ".join(out[:2]) + "." if out else ""), opp_star


def story_summary(g, plays, rows, names, nick, espn=None, limit=260):
    G = Game(g, plays, rows, names, nick)
    real = [r for r in plays if r.get("play_type") not in ("", "no_play", "qb_kneel", "qb_spike", None) and G.bwp(r) is not None]
    if len(real) < 40 or G.tied: return ""

    # -- the turning play: the biggest swing toward the winner --
    toward = (lambda r: G.bwpa(r)) if G.won else (lambda r: -G.bwpa(r))
    def notable(r):
        return (r.get("touchdown") == "1" or r.get("interception") == "1" or r.get("fumble_lost") == "1" or
                r.get("play_type") == "field_goal" or r.get("fourth_down_failed") == "1" or r.get("safety") == "1" or
                _n(r, "yards_gained") >= 20)
    cand = [r for r in real if describe(G, r)]
    key = max([r for r in cand if notable(r)] or cand, key=toward, default=None)
    # -- how close the winner came to losing --
    low = min(real, key=lambda r: G.bwp(r) if G.won else 1 - G.bwp(r))
    low_pct = round(100 * (G.bwp(low) if G.won else 1 - G.bwp(low)))
    # comeback/collapse only counts when the low point came before the turning play
    margin = abs(G.bills - G.them)
    lead_changes, leader = 0, 0
    for r in real:
        b, o = score_after(G, r)
        now = (b > o) - (b < o)
        if now and leader and now != leader: lead_changes += 1
        if now: leader = now
    half = next(((score_after(G, r)) for r in reversed(real) if r.get("qtr") in ("1", "2")), (0, 0))

    # the score that put the winner ahead for good, when it came late
    decisive, prev = None, None
    for r in real:
        b, o = score_after(G, r)
        ahead = (b > o) if G.won else (o > b)
        if ahead and not prev: decisive = r
        prev = ahead
    if decisive is not None and decisive.get("play_type") == "extra_point":
        i = plays.index(decisive)
        decisive = next((x for x in reversed(plays[:i]) if x.get("touchdown") == "1"), decisive)
    late = decisive is not None and (decisive.get("qtr") == "5" or (decisive.get("qtr") == "4" and _n(decisive, "game_seconds_remaining") <= 300))

    cap = lambda t: t[:1].upper() + t[1:]
    parts = []
    k_desc = describe(G, key) if key else ""
    k_when = when(key) if key else ""
    win_line = ""
    if late and decisive is not key and describe(G, decisive):
        win_line = f"{cap(describe(G, decisive))} {when(decisive)} {'won it' if G.won else 'beat Buffalo'}."
    if key is not None and plays.index(low) <= plays.index(key) and low_pct <= (25 if G.won else 20):
        b, o = score_after(G, low)
        if G.won:
            parts.append(f"Trailed {o}-{b} {when(low)} ({low_pct}% win chance)." if o > b else f"Win chance fell to {low_pct}% {when(low)}.")
        else:
            parts.append(f"Led {b}-{o} {when(low)} ({100 - low_pct}% win chance)." if b > o else f"Win chance reached {100 - low_pct}% {when(low)}.")
        parts.append(f"Turning point: {k_desc} {k_when}." if win_line or not late else f"{cap(k_desc)} {k_when} {'won it' if G.won else 'beat Buffalo'}.")
        if win_line: parts.append(win_line)
    elif key is not None and margin <= 8:
        if lead_changes >= 3: parts.append(f"{lead_changes} lead changes.")
        if key is decisive or (late and not win_line):
            parts.append(f"{cap(k_desc)} {k_when} {'won it' if G.won else 'beat Buffalo'}.")
        else:
            parts.append(f"Turning point: {k_desc} {k_when}.")
            if win_line: parts.append(win_line)
    elif key is not None:
        hb, ho = half
        if G.them == 0: parts.append(f"Shut out the {G.on}.")
        parts.append(f"{'Up' if hb > ho else 'Down'} {max(hb, ho)}-{min(hb, ho)} at half." if hb != ho else f"Tied {hb}-{ho} at half.")
        parts.append(f"Turning point: {k_desc} {k_when}.")
    if G.them == 0 and "Shut out" not in " ".join(parts): parts.append(f"Shut out the {G.on}.")
    parts.insert(0, opener(G, plays))
    star, opp_star = standouts(G)
    # context notes are the most interesting extras: put them right after the story
    notes = espn_notes(G, espn)
    ordered = parts + notes + [x for x in (star, opp_star) if x]
    text = ""
    for p in ordered:
        if not p: continue
        nxt = (text + " " + p).strip()
        if len(nxt) > limit and text: continue
        text = nxt
    # short (usually lopsided) games: add smaller standouts until it reads like a story
    for p in fillers(G, text, half):
        if len(text) >= 150: break
        if len(text) + 1 + len(p) <= limit: text = f"{text} {p}"
    return text


def fillers(G, text, half=None):
    """Smaller facts for short summaries, skipping anyone already named."""
    out, bf, of = [], [s for s in G.rows if s["team"] == "BUF"], [s for s in G.rows if s["team"] == G.opp]
    used = set(re.findall(r"[A-Z][a-z'.-]+", text))
    def named(s):
        if _last(s["player_display_name"]) in used or _last(s["player_display_name"]) in text: return True
        used.add(_last(s["player_display_name"])); return False
    for s in sorted(bf, key=lambda s: -_n(s, "rushing_yards")):
        if 60 <= _n(s, "rushing_yards") < 90 and _n(s, "attempts") < 5 and not named(s):
            t = int(_n(s, "rushing_tds")); line = f"{s['player_display_name']} ran for {int(_n(s, 'rushing_yards'))}" + (f" and {t} TD" if t > 1 else " and a TD" if t else "")
            if _n(s, "receiving_yards") >= 40: line += f", plus {int(_n(s, 'receptions'))}-{int(_n(s, 'receiving_yards'))} receiving"
            out.append(line + "."); break
    for s in sorted(bf, key=lambda s: -_n(s, "receiving_yards")):
        if 60 <= _n(s, "receiving_yards") < 90 and not named(s):
            out.append(f"{s['player_display_name']} {int(_n(s, 'receptions'))}-{int(_n(s, 'receiving_yards'))}" + (", TD." if _n(s, "receiving_tds") else ".")); break
    sacks = sum(_n(s, "def_sacks") for s in bf)
    if sacks >= 4: out.append(f"The defense had {sacks:g} sacks.")
    oq = max(of, key=lambda s: _n(s, "passing_tds") * 100 + _n(s, "passing_yards"), default=None)
    if oq and not named(oq) and (_n(oq, "passing_tds") >= 3 or 250 <= _n(oq, "passing_yards") < 300):
        out.append(f"{oq['player_display_name']} threw for {int(_n(oq, 'passing_yards'))} and {int(_n(oq, 'passing_tds'))} TD.")
    orb = max(of, key=lambda s: _n(s, "rushing_yards"), default=None)
    if orb and not named(orb) and 100 <= _n(orb, "rushing_yards") < 130:
        out.append(f"{orb['player_display_name']} ran for {int(_n(orb, 'rushing_yards'))}.")
    if half and "at half" not in text and half != (0, 0):
        hb, ho = half
        out.insert(0, f"{'Up' if hb > ho else 'Down'} {max(hb, ho)}-{min(hb, ho)} at half." if hb != ho else f"Tied {hb}-{ho} at half.")
    return out
