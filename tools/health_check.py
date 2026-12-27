"""Weekly health check for the live site. Sends a phone alert (ntfy) only when something is wrong.

Checks:
  * the site and games.js load, and games.js still lists every replay
  * every YouTube video on the site is still public and embeddable (YouTube Data API when YT_API_KEY is set,
    otherwise YouTube's oEmbed endpoint)
  * a random sample of NFL.com game-center links still opens

Usage:  python tools/health_check.py        (env: NTFY_TOPIC, YT_API_KEY, optional SITE, RUN_URL)
Exits 1 when it finds a problem, so the Actions run shows as failed too.
"""
import json, os, random, sys, urllib.error, urllib.parse, urllib.request

SITE = os.environ.get("SITE", "https://rye14001.github.io/bills-replay-vault/").rstrip("/") + "/"
API_KEY = os.environ.get("YT_API_KEY", "").strip()
NTFY = os.environ.get("NTFY_TOPIC", "").strip()
UA = {"User-Agent": "Mozilla/5.0 (bills-replay-vault health check)"}
MIN_GAMES = 300
NFL_SAMPLE = 15

problems = []

def get(url, timeout=30):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.status, r.read()

# ---- site + data -------------------------------------------------------------
games = []
try:
    st, body = get(SITE)
    if st != 200 or b"Bills Replay Vault" not in body: problems.append(f"Site returned {st} or unexpected content")
except Exception as e:
    problems.append(f"Site did not load: {e}")
try:
    st, body = get(SITE + "games.js?health=" + str(random.random()))
    s = body.decode("utf-8")
    start = s.index("window.GAMES = ") + len("window.GAMES = ")
    games = json.loads(s[start:s.index("];", start) + 1])
    if len(games) < MIN_GAMES: problems.append(f"games.js lists only {len(games)} replays (expected {MIN_GAMES}+)")
except Exception as e:
    problems.append(f"games.js did not load or parse: {e}")

# ---- YouTube videos ----------------------------------------------------------
vids = {}
for g in games:
    label = f"{g.get('date')} {g.get('title')}"
    if g.get("src") == "youtube": vids[g["id"]] = label + " (full game)"
    if g.get("hl"): vids[g["hl"]["id"]] = label + " (highlights)"
bad_vids = []
ids = list(vids)
if API_KEY:
    for i in range(0, len(ids), 50):
        chunk = ids[i:i + 50]
        q = urllib.parse.urlencode({"part": "status", "id": ",".join(chunk), "key": API_KEY})
        try:
            items = json.loads(get("https://www.googleapis.com/youtube/v3/videos?" + q)[1])["items"]
        except Exception as e:
            problems.append(f"YouTube API request failed: {e}"); break
        st = {it["id"]: it["status"] for it in items}
        for v in chunk:
            s = st.get(v)
            if not s: bad_vids.append(f"{vids[v]}: removed or private")
            elif s.get("privacyStatus") != "public": bad_vids.append(f"{vids[v]}: {s.get('privacyStatus')}")
            elif not s.get("embeddable"): bad_vids.append(f"{vids[v]}: embedding turned off")
else:
    for v in ids:
        u = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(f"https://www.youtube.com/watch?v={v}")
        try: get(u, 20)
        except urllib.error.HTTPError as e: bad_vids.append(f"{vids[v]}: HTTP {e.code}")
        except Exception: pass   # network blip: don't alert on it
problems += bad_vids

# ---- NFL.com game-center links (sample) --------------------------------------
links = [g["url"] for g in games if g.get("url")]
sample = random.sample(links, min(NFL_SAMPLE, len(links)))
dead = []
for u in sample:
    try: get(u, 25)
    except Exception as e: dead.append(f"{u} ({getattr(e, 'code', e)})")
if len(dead) >= 3:   # one or two can be a hiccup on NFL.com's side
    problems.append(f"{len(dead)} of {len(sample)} sampled NFL.com links failed, e.g. {dead[0]}")

# ---- report ------------------------------------------------------------------
print(f"{len(games)} replays, {len(ids)} videos checked ({'API' if API_KEY else 'oEmbed'}), "
      f"{len(sample)} NFL.com links sampled ({len(dead)} failed)")
if not problems:
    print("all good"); sys.exit(0)
print("PROBLEMS:\n  " + "\n  ".join(problems))
if NTFY:
    msg = "\n".join(problems[:6]) + (f"\n...and {len(problems) - 6} more" if len(problems) > 6 else "")
    req = urllib.request.Request(f"https://ntfy.sh/{NTFY}", data=msg.encode("utf-8"), method="POST",
                                 headers={"Title": "Bills Vault health check found a problem", "Tags": "warning",
                                          "Click": os.environ.get("RUN_URL", SITE)})
    try: urllib.request.urlopen(req, timeout=20)
    except Exception as e: print(f"ntfy failed: {e}")
sys.exit(1)
