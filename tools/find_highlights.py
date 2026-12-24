"""Find the official NFL YouTube highlight video for each game in the spreadsheet.

Searches the @NFL channel for each game, keeps only videos whose title names both teams, the season
and the week/round, and prefers "Extended" / "Game Highlights" cuts. Results are cached in
tools/highlights.json (hand-edit that file to fix or add a match; re-runs keep existing entries).

Usage:  python tools/find_highlights.py [--redo]
"""
import io, json, os, re, sys, time, urllib.parse, urllib.request
import openpyxl

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tools", "highlights.json")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
      "Accept-Language": "en-US,en"}

ALIASES = {"Commanders": ["Commanders", "Washington"], "Washington": ["Washington", "Football Team", "Redskins"],
           "Redskins": ["Redskins", "Washington"], "Raiders": ["Raiders"], "Chargers": ["Chargers"], "Rams": ["Rams"]}
ROUND = {"WC": ["Wild Card", "Wild-Card"], "DIV": ["Divisional"], "AFC": ["AFC Championship", "Championship"]}
ROUND_Q = {"WC": "Wild Card", "DIV": "Divisional Round", "AFC": "AFC Championship"}

def get(url):
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read().decode("utf-8", "ignore")
        except Exception:
            time.sleep(2 + i * 2)
    return ""

def search(q):
    html = get("https://www.youtube.com/@NFL/search?query=" + urllib.parse.quote(q))
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
    if not m: return []
    out = {}
    def walk(o):
        if isinstance(o, dict):
            if "videoRenderer" in o:
                v = o["videoRenderer"]
                t = "".join(r.get("text", "") for r in v.get("title", {}).get("runs", []))
                ln = v.get("lengthText", {}).get("simpleText", "")
                secs = 0
                for p in ln.split(":"):
                    if p.isdigit(): secs = secs * 60 + int(p)
                out[v["videoId"]] = (t, secs)
            for x in o.values(): walk(x)
        elif isinstance(o, list):
            for x in o: walk(x)
    walk(json.loads(m.group(1)))
    return [(k, t, s) for k, (t, s) in out.items()]

def score(title, secs, opp, season, week):
    t = title.lower()
    if "highlight" not in t or "bills" not in t: return -1
    if not any(a.lower() in t for a in ALIASES.get(opp, [opp])): return -1
    if any(x in t for x in ("every ", "top ", "season highlights", "career", "rookie", "mic'd", "film", "breakdown", "fantasy", "madden", "condensed")): return -1
    if str(season) not in t: return -1
    if week.isdigit():
        if not re.search(rf"week {week}\b", t): return -1
    elif not any(r.lower() in t for r in ROUND[week]): return -1
    s = 10
    if "extended" in t: s += 5
    if "game highlights" in t: s += 3
    s += min(secs, 1500) / 300          # longer cut wins ties
    if secs < 180: s -= 8               # skip short clips
    return s

def main():
    wb = openpyxl.load_workbook(os.path.join(ROOT, "Bills_Josh_Allen_Games.xlsx"), data_only=True)
    ws = wb.worksheets[0]
    hdr = [c.value for c in ws[1]]
    rows = [dict(zip(hdr, r)) for r in ws.iter_rows(min_row=2, values_only=True) if r[0]]
    found = {} if "--redo" in sys.argv or not os.path.exists(OUT) else json.load(open(OUT, encoding="utf-8"))
    for r in rows:
        season, week, opp = r["Season"], str(r["Week"]), r["Opponent"]
        key = f"{season}|{week}|{opp}"
        if key in found or r["Result"] == "NC": continue
        when = f"Week {week}" if week.isdigit() else ROUND_Q[week]
        queries = [f"Bills {opp} Game Highlights {season} {when}",
                   f"Bills vs. {opp} {when} Highlights NFL {season}",
                   f"{opp} vs. Bills highlights {season} {when}"]
        best = None
        for q in queries:
            for vid, title, secs in search(q):
                sc = score(title, secs, opp, season, week)
                if sc > 0 and (best is None or sc > best[0]): best = (sc, vid, title, secs)
            if best and best[0] >= 13: break
            time.sleep(0.4)
        found[key] = {"id": best[1], "title": best[2], "secs": best[3]} if best else None
        print(("OK  " if best else "MISS"), key, "->", best[2] if best else "")
        json.dump(found, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    hits = sum(1 for v in found.values() if v)
    print(f"{hits}/{len(found)} games have an official highlight video", file=sys.stderr)

if __name__ == "__main__":
    main()
