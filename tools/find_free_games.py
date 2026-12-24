"""Look for new free, official Bills full-game replays on the NFL's YouTube channel.

Candidates: the channel's newest uploads (about 500) plus a channel search for Bills full games
(YouTube Data API when YT_API_KEY is set). Rules live in free_game_rules.py.

  * passes the rules and names exactly one Bills game in the schedule -> added to tools/free_games.json
  * passes the rules but can't be pinned to one game (e.g. pre-1999)  -> queued in tools/free_review.json
    as "pending"; review_issues.py opens a GitHub issue and sends a phone alert for it.

Usage:  python tools/find_free_games.py [--pages N]
"""
import csv, json, os, re, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import free_game_rules as R

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FREE = os.path.join(ROOT, "tools", "free_games.json")
REVIEW = os.path.join(ROOT, "tools", "free_review.json")
GAMES_CSV = os.path.join(ROOT, "tools", ".cache", "games.csv")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
      "Accept-Language": "en-US,en"}
API_KEY = os.environ.get("YT_API_KEY", "").strip()

def get(url, data=None):
    h = dict(UA)
    if data is not None: h["Content-Type"] = "application/json"
    for i in range(3):
        try:
            req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None, headers=h)
            return urllib.request.urlopen(req, timeout=40).read().decode("utf-8", "ignore")
        except Exception:
            time.sleep(2 + 2 * i)
    return ""

def secs_of(txt):
    s = 0
    for p in (txt or "").split(":"):
        if not p.isdigit(): return 0
        s = s * 60 + int(p)
    return s

def walk(o, found, conts):
    """Collect (id -> (secs, title)) from YouTube page data, in both the old and new layouts."""
    if isinstance(o, dict):
        for k in ("videoRenderer", "playlistVideoRenderer"):
            if k in o:
                v = o[k]
                t = "".join(r.get("text", "") for r in v.get("title", {}).get("runs", [])) or v.get("title", {}).get("simpleText", "")
                found[v["videoId"]] = (int(v.get("lengthSeconds") or 0) or secs_of(v.get("lengthText", {}).get("simpleText")), t)
        if "lockupViewModel" in o:
            l = o["lockupViewModel"]; vid = l.get("contentId")
            t = l.get("metadata", {}).get("lockupMetadataViewModel", {}).get("title", {}).get("content", "")
            m = re.search(r'"thumbnailBadgeViewModel": ?\{"text": ?"([\d:]+)"', json.dumps(l))
            if vid and len(vid) == 11: found[vid] = (secs_of(m.group(1)) if m else 0, t)
        cc = o.get("continuationCommand")
        if isinstance(cc, dict) and cc.get("token"): conts.append(cc["token"])
        for x in o.values(): walk(x, found, conts)
    elif isinstance(o, list):
        for x in o: walk(x, found, conts)

def initial_data(html):
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
    return json.loads(m.group(1)) if m else {}

def newest_uploads(pages):
    """The channel's uploads playlist, newest first."""
    html = get("https://www.youtube.com/playlist?list=UU" + R.NFL_CHANNEL[2:])
    key = re.search(r'"INNERTUBE_API_KEY":"([^"]+)"', html); ver = re.search(r'"INNERTUBE_CLIENT_VERSION":"([^"]+)"', html)
    found, conts = {}, []
    walk(initial_data(html), found, conts)
    n = 0
    while conts and key and n < pages:
        n += 1
        body = {"context": {"client": {"clientName": "WEB", "clientVersion": ver.group(1)}}, "continuation": conts.pop()}
        txt = get(f"https://www.youtube.com/youtubei/v1/browse?key={key.group(1)}", body)
        if txt: walk(json.loads(txt), found, conts)
    return found

def channel_search(q):
    found = {}
    if API_KEY:
        base = "https://www.googleapis.com/youtube/v3/"
        txt = get(base + "search?" + urllib.parse.urlencode({"part": "snippet", "channelId": R.NFL_CHANNEL, "q": q,
                                                              "type": "video", "order": "date", "maxResults": 25, "key": API_KEY}))
        ids = [i["id"]["videoId"] for i in json.loads(txt or "{}").get("items", [])]
        if ids:
            det = json.loads(get(base + "videos?" + urllib.parse.urlencode({"part": "contentDetails,snippet", "id": ",".join(ids), "key": API_KEY})) or "{}")
            import html as h
            for v in det.get("items", []):
                if v["snippet"]["channelId"] != R.NFL_CHANNEL: continue
                d = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", v["contentDetails"]["duration"])
                dd, hh, mm, ss = (int(x or 0) for x in d.groups()) if d else (0, 0, 0, 0)
                found[v["id"]] = (((dd * 24 + hh) * 60 + mm) * 60 + ss, h.unescape(v["snippet"]["title"]))
        return found
    walk(initial_data(get("https://www.youtube.com/@NFL/search?query=" + urllib.parse.quote(q))), found, [])
    return found

def fmt(secs):
    return f"{secs // 3600}:{secs % 3600 // 60:02d}:{secs % 60:02d}"

LABEL = {"WC": "AFC Wild Card", "DIV": "AFC Divisional", "CON": "AFC Championship", "SB": "Super Bowl"}
def entry(vid, secs, row):
    """A free_games.json record for a matched schedule row."""
    home = row["home_team"] == "BUF"
    opp = row["away_team"] if home else row["home_team"]
    season = int(row["season"])
    loc = "neutral" if row["location"] == "Neutral" else "home" if home else "away"
    gt = row["game_type"]
    return {"id": vid, "date": row["gameday"], "season": season,
            "type": "regular" if gt == "REG" else "superbowl" if gt == "SB" else "playoff",
            "label": f"Week {row['week']}" if gt == "REG" else LABEL[gt], "loc": loc,
            "title": f"Bills {'at' if loc == 'away' else 'vs.'} {R.nick(opp, season)}",
            "opp": R.full(opp, season), "oppShort": R.nick(opp, season),
            "bills": int(row["home_score"] if home else row["away_score"]),
            "them": int(row["away_score"] if home else row["home_score"]), "players": [], "dur": fmt(secs)}

def main():
    pages = int(sys.argv[sys.argv.index("--pages") + 1]) if "--pages" in sys.argv else 5
    free = json.load(open(FREE, encoding="utf-8"))
    review = json.load(open(REVIEW, encoding="utf-8")) if os.path.exists(REVIEW) else {}
    sched = list(csv.DictReader(open(GAMES_CSV, encoding="utf-8")))
    known_ids, known_dates = {g["id"] for g in free}, {g["date"] for g in free}

    cands = newest_uploads(pages)
    for q in ("Buffalo Bills full game", "Bills throwback game of the week"):
        cands.update(channel_search(q))
    print(f"checked {len(cands)} NFL videos ({'YouTube Data API' if API_KEY else 'YouTube pages'} for search)", file=sys.stderr)
    if not cands:
        sys.exit("no videos returned by YouTube; not updating")

    added = queued = 0
    for vid, (secs, title) in cands.items():
        if vid in known_ids or vid in review: continue
        ok, why = R.is_full_game(R.NFL_CHANNEL, secs, title)
        if not ok: continue
        m = R.match_game(title, sched)
        g = m["game"]
        if g and g["home_score"] and g["gameday"] not in known_dates:
            free.append(entry(vid, secs, g)); known_ids.add(vid); known_dates.add(g["gameday"]); added += 1
            print("ADDED ", g["gameday"], title)
        else:
            why = "a free replay of that game is already listed" if g and g["gameday"] in known_dates else m["why"] or "no final score yet"
            review[vid] = {"title": title, "secs": secs, "season": m["season"], "week": m["week"], "opp": m["opp"],
                           "date": g["gameday"] if g else None, "why": why, "status": "pending", "issue": None}
            queued += 1
            print("REVIEW", vid, why, "|", title)
    free.sort(key=lambda x: x["date"])
    with open(FREE, "w", encoding="utf-8") as f: json.dump(free, f, ensure_ascii=False, indent=1); f.write("\n")
    with open(REVIEW, "w", encoding="utf-8") as f: json.dump(review, f, ensure_ascii=False, indent=1); f.write("\n")
    print(f"{added} added, {queued} sent to review", file=sys.stderr)

if __name__ == "__main__":
    main()
