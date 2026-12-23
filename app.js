(() => {
  "use strict";
  const GAMES = (window.GAMES || []).map(g => ({
    ...g,
    result: g.bills > g.them ? "W" : "L",
    post: g.type !== "regular",
    haystack: [g.title, g.opp, g.label, g.season, ...g.players].join(" ").toLowerCase()
  }));

  const DUR = {
    "BUqEF22OQQM": "2:52:16", "6DsO7n52GcI": "1:59:47", "XxsZf9G_W14": "1:59:57", "Y1kipcNnlpQ": "2:08:13",
    "7NwCCrzarZs": "2:30:48", "qMmcIR9maQs": "2:13:24", "eoE0VLUz00o": "2:10:37", "lS4H_FyeLXk": "2:26:04",
    "wuwstYEhAwc": "2:22:03", "zRl3W7xWTUs": "2:10:12", "KgxGVUlKv7E": "2:05:29", "CSx-hbOD-dg": "2:39:28",
    "iIlNNJy1VJw": "1:52:31", "hfBFVWYPV2U": "2:15:51", "-p4F0l0Bw8w": "1:46:33", "Hc6D6PJu1K4": "1:59:46",
    "McYwjU1ErO4": "2:07:24", "4gxq8Na22nA": "1:53:08", "8QPDsrpMh9o": "2:05:18", "JMZDdob8W8s": "3:22:08",
    "7TyuCc1VfUw": "2:28:45", "3f6nuoB9228": "2:00:52", "_dEDh5hd_Mg": "2:15:59"
  };

  const $ = id => document.getElementById(id);
  const el = { q: $("q"), season: $("season"), opp: $("opp"), player: $("player"), type: $("type"),
               result: $("result"), loc: $("loc"), sort: $("sort"), grid: $("grid"), count: $("count"), stats: $("stats") };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const LOC = { home: "Home", away: "Away", neutral: "Neutral site" };

  // ---- populate dropdowns ----
  const uniq = arr => [...new Set(arr)];
  const fill = (sel, values) => values.forEach(v => sel.insertAdjacentHTML("beforeend", `<option value="${esc(v)}">${esc(v)}</option>`));
  fill(el.season, uniq(GAMES.map(g => g.season)).sort((a, b) => b - a));
  fill(el.opp, uniq(GAMES.map(g => g.opp)).sort());
  // players ordered by number of replays, then name
  const pc = {};
  GAMES.forEach(g => g.players.forEach(p => (pc[p] = (pc[p] || 0) + 1)));
  Object.keys(pc).sort((a, b) => pc[b] - pc[a] || a.localeCompare(b))
    .forEach(p => el.player.insertAdjacentHTML("beforeend", `<option value="${esc(p)}">${esc(p)} (${pc[p]})</option>`));

  // ---- URL state (shareable filters) ----
  const KEYS = ["q", "season", "opp", "player", "type", "result", "loc", "sort"];
  const params = new URLSearchParams(location.search);
  KEYS.forEach(k => { if (params.has(k)) el[k].value = params.get(k); });

  function current() {
    const f = {}; KEYS.forEach(k => (f[k] = el[k].value.trim())); return f;
  }

  function matches(g, f) {
    if (f.q && !f.q.toLowerCase().split(/\s+/).every(t => g.haystack.includes(t))) return false;
    if (f.season && String(g.season) !== f.season) return false;
    if (f.opp && g.opp !== f.opp) return false;
    if (f.player && !g.players.includes(f.player)) return false;
    if (f.type === "regular" && g.type !== "regular") return false;
    if (f.type === "post" && !g.post) return false;
    if (f.type === "superbowl" && g.type !== "superbowl") return false;
    if (f.result && g.result !== f.result) return false;
    if (f.loc && g.loc !== f.loc) return false;
    return true;
  }

  function renderStats(list) {
    const wins = list.filter(g => g.result === "W").length;
    const seasons = uniq(list.map(g => g.season)).sort((a, b) => a - b);
    const span = seasons.length ? (seasons.length > 1 ? `${seasons[0]}–${seasons[seasons.length - 1]}` : seasons[0]) : "—";
    const items = [
      [list.length, "Full-game replays"],
      [list.filter(g => g.post).length, "Playoff games"],
      [`${wins}–${list.length - wins}`, "Bills record"],
      [seasons.length, `Seasons · ${span}`]
    ];
    el.stats.innerHTML = items.map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("");
  }

  function card(g, i) {
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(g.id)}`;
    const tagCls = g.type === "superbowl" ? "tag sb" : g.post ? "tag post" : "tag";
    const players = g.players.map(p => `<b>${esc(p)}</b>`).join(", ");
    return `
      <article class="card" style="animation-delay:${Math.min(i, 12) * 35}ms">
        <a class="thumb" href="${url}" target="_blank" rel="noopener" aria-label="Watch ${esc(g.title)} on YouTube">
          <img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(g.id)}/maxresdefault.jpg"
               onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(g.id)}/hqdefault.jpg'">
          <span class="play"><svg width="20" height="22" viewBox="0 0 20 22"><path d="M0 0l20 11L0 22z" fill="#fff"/></svg></span>
          ${DUR[g.id] ? `<span class="dur">${DUR[g.id]}</span>` : ""}
        </a>
        <div class="body">
          <div class="tags"><span class="${tagCls}">${esc(g.label)}</span><span class="tag">${LOC[g.loc]}</span></div>
          <h3>${esc(g.title)}</h3>
          <div class="score">
            <span class="wl ${g.result}" title="${g.result === "W" ? "Win" : "Loss"}">${g.result}</span>
            <span>Bills</span><b>${g.bills}</b><span class="dash">–</span><b>${g.them}</b><span>${esc(g.oppShort)}</span>
            ${g.ot ? `<span class="ot">OT</span>` : ""}
          </div>
          <p class="meta">${fmtDate(g.date)} · ${g.season} season · ${g.loc === "away" ? "at" : "vs."} ${esc(g.opp)}</p>
          <p class="players">Key players: ${players}</p>
          <div class="actions">
            <a class="watch" href="${url}" target="_blank" rel="noopener">▶ Watch full game</a>
            <span class="src">NFL on YouTube</span>
          </div>
        </div>
      </article>`;
  }

  function render() {
    const f = current();
    const list = GAMES.filter(g => matches(g, f))
      .sort((a, b) => (f.sort === "desc" ? -1 : 1) * a.date.localeCompare(b.date));
    renderStats(list);
    const active = KEYS.some(k => k !== "sort" && f[k]);
    el.count.textContent = active
      ? `Showing ${list.length} of ${GAMES.length} replays, ${f.sort === "desc" ? "newest" : "oldest"} first`
      : `Showing all ${GAMES.length} replays, ${f.sort === "desc" ? "newest" : "oldest"} first`;
    el.grid.innerHTML = list.length ? list.map(card).join("")
      : `<div class="empty">No replays match those filters. <br>Try clearing one or two.</div>`;
    const p = new URLSearchParams();
    KEYS.forEach(k => { if (f[k] && !(k === "sort" && f[k] === "asc")) p.set(k, f[k]); });
    history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
  }

  let t;
  el.q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(render, 120); });
  KEYS.filter(k => k !== "q").forEach(k => el[k].addEventListener("change", render));
  $("clear").addEventListener("click", () => { KEYS.forEach(k => (el[k].value = k === "sort" ? "asc" : "")); render(); });
  render();

  // ---- card cursor glow ----
  el.grid.addEventListener("pointermove", e => {
    const c = e.target.closest(".card"); if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--cx", `${e.clientX - r.left}px`);
    c.style.setProperty("--cy", `${e.clientY - r.top}px`);
  });

  // ---- dazzle: page spotlight + sparkle trail ----
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  if (reduce || !fine) return;

  const root = document.documentElement;
  const cv = $("sparkles"), ctx = cv.getContext("2d");
  const COLORS = ["#ffffff", "#c60c30", "#ff4d6d", "#00338d", "#6f9bff", "#ffd6de"];
  let W, H, dpr, parts = [], last = null, raf = null;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr;
    cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
  }
  resize(); addEventListener("resize", resize);

  function spawn(x, y, n, burst) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (burst ? 2.5 : 0.6) + Math.random() * (burst ? 4 : 1.4);
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (burst ? 0 : 0.4),
                   life: 1, decay: 0.012 + Math.random() * 0.02, size: 1 + Math.random() * (burst ? 3 : 2.4),
                   color: COLORS[(Math.random() * COLORS.length) | 0], star: Math.random() < 0.35, rot: Math.random() * Math.PI });
    }
    if (parts.length > 500) parts.splice(0, parts.length - 500);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function star(x, y, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? r * 0.35 : r, a = rot + (i * Math.PI) / 4;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }

  function tick() {
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy = p.vy * 0.96 + 0.03; p.life -= p.decay; p.rot += 0.08;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color; ctx.shadowBlur = 12 * dpr;
      const r = p.size * dpr * (0.6 + p.life * 0.6);
      if (p.star) star(p.x * dpr, p.y * dpr, r * 2.2, p.rot);
      else { ctx.beginPath(); ctx.arc(p.x * dpr, p.y * dpr, r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    raf = parts.length ? requestAnimationFrame(tick) : null;
    if (!raf) ctx.clearRect(0, 0, W, H);
  }

  addEventListener("pointermove", e => {
    root.style.setProperty("--mx", e.clientX + "px");
    root.style.setProperty("--my", e.clientY + "px");
    const d = last ? Math.hypot(e.clientX - last.x, e.clientY - last.y) : 0;
    last = { x: e.clientX, y: e.clientY };
    spawn(e.clientX, e.clientY, Math.min(1 + (d / 14) | 0, 5), false);
  }, { passive: true });
  addEventListener("pointerdown", e => spawn(e.clientX, e.clientY, 28, true), { passive: true });
})();
