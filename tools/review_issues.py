"""Review queue for free full-game videos the finder couldn't pin to one game.

  python tools/review_issues.py open     open a GitHub issue + send an ntfy phone alert for each new pending video
  python tools/review_issues.py apply    act on an owner's comment (env ISSUE_NUMBER, COMMENT):
        approve                                  schedule game the bot already identified (1999+)
        approve date=1991-01-20                  pick the game by date (1999+ fills in the rest)
        approve date=1991-01-20 score=51-3 loc=home [summary="..."] [title="..."]    pre-1999 game
        reject                                   not a full game / not wanted: never ask again

Needs the gh CLI (GH_TOKEN) for issues; NTFY_TOPIC (secret) for alerts, NTFY_SERVER optional (default ntfy.sh).
"""
import csv, json, os, re, subprocess, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import free_game_rules as R
from find_free_games import entry, fmt, FREE, REVIEW, GAMES_CSV, LABEL

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUMMARIES = os.path.join(ROOT, "tools", "summaries.csv")
REPO = os.environ.get("GITHUB_REPOSITORY", "rye14001/bills-replay-vault")
TAG = "free-game-review"

def gh(*args):
    return subprocess.run(["gh", *args, "-R", REPO], check=True, capture_output=True, text=True).stdout.strip()

def notify(title, message, url=None, tags="football", priority="high"):
    topic = os.environ.get("NTFY_TOPIC", "").strip()
    if not topic:
        print("NTFY_TOPIC not set; no phone alert sent", file=sys.stderr); return
    server = os.environ.get("NTFY_SERVER", "https://ntfy.sh").rstrip("/")
    h = {"Title": title.encode("ascii", "ignore").decode(), "Tags": tags, "Priority": priority}
    if url: h["Click"] = url
    urllib.request.urlopen(urllib.request.Request(f"{server}/{topic}", data=message.encode("utf-8"), headers=h), timeout=20)

def save(review):
    with open(REVIEW, "w", encoding="utf-8") as f: json.dump(review, f, ensure_ascii=False, indent=1); f.write("\n")

def open_issues():
    review = json.load(open(REVIEW, encoding="utf-8")) if os.path.exists(REVIEW) else {}
    for vid, it in review.items():
        if it["status"] != "pending" or it.get("issue"): continue
        week = it.get("week") or "?"
        guess = f"season {it.get('season') or '?'}, {('week ' + week) if str(week).isdigit() else week}, vs {it.get('opp') or '?'}"
        hint = ("`approve`" if it.get("date") else
                "`approve date=YYYY-MM-DD`" if (it.get("season") or 0) >= 1999 else
                "`approve date=YYYY-MM-DD score=BILLS-OPP loc=home|away|neutral` (optionally `summary=\"...\"`)")
        body = (f"The auto-update found an official NFL upload that looks like a free Bills full game, "
                f"but couldn't match it to one game on its own.\n\n"
                f"**Video:** [{it['title']}](https://www.youtube.com/watch?v={vid}) ({fmt(it['secs'])})\n"
                f"**Read from the title:** {guess}\n**Why it needs you:** {it['why']}\n\n"
                f"Reply with a comment:\n- {hint} to add it\n- `reject` to skip it for good\n")
        url = gh("issue", "create", "--title", f"Review free full game: {it['title'][:80]}", "--body", body, "--label", TAG)
        it["issue"] = int(url.rstrip("/").split("/")[-1])
        save(review)
        print("opened", url)
        notify("Bills Replay Vault: approval needed", f"{it['title']}\n{it['why']}. Tap to approve or reject.", url)

def apply():
    num, text = int(os.environ["ISSUE_NUMBER"]), os.environ.get("COMMENT", "").strip()
    review = json.load(open(REVIEW, encoding="utf-8"))
    vid = next((v for v, it in review.items() if it.get("issue") == num), None)
    if not vid: sys.exit(f"issue #{num} is not in the review queue")
    it = review[vid]
    words = text.split()
    cmd = words[0].lower() if words else ""
    if cmd == "reject":
        it["status"] = "rejected"; save(review)
        gh("issue", "close", str(num), "--comment", "Rejected; this video won't be suggested again.")
        return
    if cmd != "approve":
        print("comment is not approve/reject; ignoring"); return
    # key=value or key="value with spaces"; quotes may be straight or curly (phone keyboards)
    norm = text.replace("\u201c", '"').replace("\u201d", '"')
    opts = {k.lower(): (quoted or bare) for k, quoted, bare in re.findall(r'(\w+)=(?:"([^"]*)"|(\S+))', norm)}

    def fail(msg):
        gh("issue", "comment", str(num), "--body", f"Couldn't add it: {msg}")
        sys.exit(msg)

    date = opts.get("date") or it.get("date")
    if not date or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date): fail("give the game date, e.g. `approve date=1991-01-20`")
    free = json.load(open(FREE, encoding="utf-8"))
    if any(g["date"] == date for g in free): fail(f"a free replay for {date} is already listed")
    sched = list(csv.DictReader(open(GAMES_CSV, encoding="utf-8")))
    row = next((r for r in sched if r["gameday"] == date and "BUF" in (r["home_team"], r["away_team"]) and r["home_score"]), None)
    if row:
        g = entry(vid, it["secs"], row)
    else:                                         # before 1999: no schedule data, so the comment supplies it
        sc = re.fullmatch(r"(\d+)-(\d+)", opts.get("score", ""))
        loc = opts.get("loc", "").lower()
        if not sc or loc not in ("home", "away", "neutral"):
            fail("no schedule data for that date; add `score=BILLS-OPP loc=home|away|neutral`")
        if not it.get("opp"): fail("the title doesn't name the opponent")
        season = it.get("season") or (int(date[:4]) - (1 if date[5:7] in ("01", "02") else 0))
        week = str(it.get("week") or "")
        gt = "regular" if week.isdigit() else "superbowl" if week == "SB" else "playoff"
        g = {"id": vid, "date": date, "season": season, "type": gt,
             "label": f"Week {week}" if week.isdigit() else LABEL.get(week, "Playoffs"), "loc": loc,
             "title": f"Bills {'at' if loc == 'away' else 'vs.'} {R.nick(it['opp'], season)}",
             "opp": R.full(it["opp"], season), "oppShort": R.nick(it["opp"], season),
             "bills": int(sc.group(1)), "them": int(sc.group(2)), "players": [], "dur": fmt(it["secs"])}
    if opts.get("title"): g["title"] = opts["title"]
    free.append(g); free.sort(key=lambda x: x["date"])
    with open(FREE, "w", encoding="utf-8") as f: json.dump(free, f, ensure_ascii=False, indent=1); f.write("\n")
    if opts.get("summary"):
        wk = {"AFC Wild Card": "WC", "AFC Divisional": "DIV", "AFC Championship": "AFC"}.get(g["label"],
              "SB" if g["type"] == "superbowl" else g["label"].replace("Week ", ""))
        res = "W" if g["bills"] > g["them"] else "L" if g["bills"] < g["them"] else "T"
        with open(SUMMARIES, "a", encoding="utf-8", newline="") as f:
            csv.writer(f).writerow(["Allen" if g["season"] >= 2018 else "Earlier", g["season"], wk, g["oppShort"],
                                    g["loc"].title(), res, g["bills"], g["them"], "", "", opts["summary"]])
    it["status"] = "approved"; it["date"] = date; save(review)
    gh("issue", "close", str(num), "--comment", f"Added: {g['title']}, {g['label']} {g['season']} ({g['bills']}-{g['them']}). "
                                                 "The site updates in a few minutes.")

if __name__ == "__main__":
    {"open": open_issues, "apply": apply}[sys.argv[1]]()
