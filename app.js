(() => {
  "use strict";
  const GAMES = (window.GAMES || []).map(g => ({
    ...g,
    result: g.bills > g.them ? "W" : g.bills < g.them ? "L" : "T",
    post: g.type !== "regular",
    haystack: [g.title, g.opp, g.fr, g.label, g.season, g.src === "youtube" ? "free youtube" : "nfl+ nflplus", ...g.players].join(" ").toLowerCase()
  }));

  const $ = id => document.getElementById(id);
  const el = { q: $("q"), season: $("season"), opp: $("opp"), player: $("player"), type: $("type"), avail: $("avail"),
               result: $("result"), loc: $("loc"), sort: $("sort"), grid: $("grid"), count: $("count"), stats: $("stats"), more: $("more") };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const LOC = { home: "Home", away: "Away", neutral: "Neutral site" };
  const DEFAULTS = { sort: "desc" };
  const PAGE = 48;
  let shown = PAGE;

  // ---- populate dropdowns ----
  const uniq = arr => [...new Set(arr)];
  const fill = (sel, values) => values.forEach(v => sel.insertAdjacentHTML("beforeend", `<option value="${esc(v)}">${esc(v)}</option>`));
  fill(el.season, uniq(GAMES.map(g => g.season)).sort((a, b) => b - a));
  fill(el.opp, uniq(GAMES.map(g => g.fr)).sort());
  const pc = {};   // players ordered by number of replays, then name
  GAMES.forEach(g => g.players.forEach(p => (pc[p] = (pc[p] || 0) + 1)));
  Object.keys(pc).sort((a, b) => pc[b] - pc[a] || a.localeCompare(b))
    .forEach(p => el.player.insertAdjacentHTML("beforeend", `<option value="${esc(p)}">${esc(p)} (${pc[p]})</option>`));

  // ---- URL state (shareable filters) ----
  const KEYS = ["q", "season", "opp", "player", "type", "avail", "result", "loc", "sort"];
  const params = new URLSearchParams(location.search);
  KEYS.forEach(k => { el[k].value = params.has(k) ? params.get(k) : (DEFAULTS[k] || ""); });
  const current = () => Object.fromEntries(KEYS.map(k => [k, el[k].value.trim()]));

  function matches(g, f) {
    if (f.q && !f.q.toLowerCase().split(/\s+/).every(t => g.haystack.includes(t))) return false;
    if (f.season && String(g.season) !== f.season) return false;
    if (f.opp && g.fr !== f.opp) return false;
    if (f.player && !g.players.includes(f.player)) return false;
    if (f.type === "regular" && g.type !== "regular") return false;
    if (f.type === "post" && !g.post) return false;
    if (f.type === "superbowl" && g.type !== "superbowl") return false;
    if (f.avail && g.src !== f.avail) return false;
    if (f.result && g.result !== f.result) return false;
    if (f.loc && g.loc !== f.loc) return false;
    return true;
  }

  function renderStats(list) {
    const w = list.filter(g => g.result === "W").length, l = list.filter(g => g.result === "L").length;
    const t = list.length - w - l;
    const seasons = uniq(list.map(g => g.season)).sort((a, b) => a - b);
    const span = seasons.length ? (seasons.length > 1 ? `${seasons[0]}–${seasons[seasons.length - 1]}` : seasons[0]) : "—";
    const items = [
      [list.length, "Replays"],
      [list.filter(g => g.src === "youtube").length, "Free on YouTube"],
      [list.filter(g => g.post).length, "Playoff games"],
      [`${w}–${l}${t ? "–" + t : ""}`, "Bills record"],
      [seasons.length, `Seasons · ${span}`]
    ];
    el.stats.innerHTML = items.map(([v, lab]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(lab)}</span></div>`).join("");
  }

  const PLAY = `<span class="play"><svg width="20" height="22" viewBox="0 0 20 22"><path d="M0 0l20 11L0 22z" fill="#fff"/></svg></span>`;

  function thumb(g, url) {
    if (g.src === "youtube") return `
        <a class="thumb" href="${url}" target="_blank" rel="noopener" aria-label="Watch ${esc(g.title)} on YouTube">
          <img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(g.id)}/maxresdefault.jpg"
               onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(g.id)}/hqdefault.jpg'">
          ${PLAY}<span class="badge free">FREE</span>
          ${g.dur ? `<span class="dur">${esc(g.dur)}</span>` : ""}
        </a>`;
    const away = g.loc === "away";
    const bills = `<img loading="lazy" alt="Bills" src="assets/bills-logo.png">`;
    const opp = `<img loading="lazy" alt="${esc(g.oppShort)}" src="assets/teams/${esc(g.logo)}.png">`;
    return `
        <a class="thumb matchup ${g.result}" href="${url}" target="_blank" rel="noopener" aria-label="${esc(g.title)} replay on NFL+">
          <span class="mu-team">${away ? bills : opp}<b>${away ? g.bills : g.them}</b></span>
          <span class="mu-at">${g.loc === "neutral" ? "vs" : "@"}</span>
          <span class="mu-team">${away ? opp : bills}<b>${away ? g.them : g.bills}</b></span>
          <span class="badge plus">NFL+</span>
          <span class="dur">${esc(g.label)}</span>
        </a>`;
  }

  function card(g, i) {
    const yt = g.src === "youtube";
    const url = yt ? `https://www.youtube.com/watch?v=${encodeURIComponent(g.id)}` : g.url;
    const tagCls = g.type === "superbowl" ? "tag sb" : g.post ? "tag post" : "tag";
    const players = g.players.map(p => `<b>${esc(p)}</b>`).join(", ");
    return `
      <article class="card ${yt ? "is-free" : "is-plus"}" style="animation-delay:${Math.min(i % PAGE, 12) * 35}ms">
        ${thumb(g, url)}
        <div class="body">
          <div class="tags"><span class="${tagCls}">${esc(g.label)}</span><span class="tag">${LOC[g.loc]}</span></div>
          <h3>${esc(g.title)}</h3>
          <div class="score">
            <span class="wl ${g.result}" title="${{ W: "Win", L: "Loss", T: "Tie" }[g.result]}">${g.result}</span>
            <span>Bills</span><b>${g.bills}</b><span class="dash">–</span><b>${g.them}</b><span>${esc(g.oppShort)}</span>
            ${g.ot ? `<span class="ot">OT</span>` : ""}
          </div>
          <p class="meta">${fmtDate(g.date)} · ${g.season} season · ${g.loc === "away" ? "at" : "vs."} ${esc(g.opp)}</p>
          ${g.players.length ? `<p class="players">Key players: ${players}</p>` : ""}
          <div class="actions">
            <a class="watch${yt ? "" : " plus"}" href="${url}" target="_blank" rel="noopener">${yt ? "▶ Watch full game" : "Watch on NFL+"}</a>
            <span class="src">${yt ? "Free · NFL on YouTube" : "NFL+ Premium"}</span>
          </div>
        </div>
      </article>`;
  }

  let list = [];
  function render(keepPage) {
    const f = current();
    if (!keepPage) shown = PAGE;
    list = GAMES.filter(g => matches(g, f)).sort((a, b) => (f.sort === "asc" ? 1 : -1) * a.date.localeCompare(b.date));
    renderStats(list);
    const active = KEYS.some(k => f[k] && f[k] !== (DEFAULTS[k] || ""));
    const order = f.sort === "asc" ? "oldest" : "newest";
    el.count.textContent = active ? `Showing ${list.length} of ${GAMES.length} replays, ${order} first`
                                  : `Showing all ${GAMES.length} replays, ${order} first`;
    el.grid.innerHTML = list.length ? list.slice(0, shown).map(card).join("")
      : `<div class="empty">No replays match those filters. <br>Try clearing one or two.</div>`;
    el.more.hidden = list.length <= shown;
    el.more.textContent = `Show more (${list.length - shown} left)`;
    const p = new URLSearchParams();
    KEYS.forEach(k => { if (f[k] && f[k] !== (DEFAULTS[k] || "")) p.set(k, f[k]); });
    history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
  }

  el.more.addEventListener("click", () => {
    const from = shown; shown += PAGE;
    el.grid.insertAdjacentHTML("beforeend", list.slice(from, shown).map(card).join(""));
    el.more.hidden = list.length <= shown;
    el.more.textContent = `Show more (${list.length - shown} left)`;
  });
  let t;
  el.q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(render, 120); });
  KEYS.filter(k => k !== "q").forEach(k => el[k].addEventListener("change", () => render()));
  $("clear").addEventListener("click", () => { KEYS.forEach(k => (el[k].value = DEFAULTS[k] || "")); render(); });
  render();

  // ---- dazzle: spotlight, sparkle trail, card glow (one rAF loop, no per-event DOM writes) ----
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  if (reduce || !fine) return;

  const spot = document.querySelector(".spotlight");
  const cv = $("sparkles"), ctx = cv.getContext("2d");
  const COLORS = ["#ffffff", "#c60c30", "#ff4d6d", "#3d6bff", "#6f9bff", "#ffd6de"];
  const MAX = 220;
  let W, H, dpr, parts = [], raf = 0;
  let mx = -999, my = -999, lx = null, ly = null, moved = false, hoverCard = null, burst = null;

  // Pre-render each glow dot / star once; drawing a sprite is far cheaper than shadowBlur.
  const SPR = 32;
  function sprite(color, isStar) {
    const c = document.createElement("canvas"); c.width = c.height = SPR;
    const g = c.getContext("2d"), m = SPR / 2;
    const grd = g.createRadialGradient(m, m, 0, m, m, m);
    grd.addColorStop(0, "#fff"); grd.addColorStop(0.18, color); grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    if (isStar) {
      g.beginPath();
      for (let i = 0; i < 8; i++) { const r = i % 2 ? m * 0.22 : m, a = (i * Math.PI) / 4; g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r); }
      g.closePath(); g.fill();
    } else g.fillRect(0, 0, SPR, SPR);
    return c;
  }
  const SPRITES = COLORS.flatMap(c => [sprite(c, false), sprite(c, true)]);

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = cv.width = Math.round(innerWidth * dpr); H = cv.height = Math.round(innerHeight * dpr);
  }
  resize(); addEventListener("resize", resize);

  function spawn(x, y, n, big) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (big ? 2.5 : 0.5) + Math.random() * (big ? 4 : 1.3);
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (big ? 0 : 0.3), life: 1,
                   decay: 0.016 + Math.random() * 0.02, size: (big ? 10 : 7) + Math.random() * (big ? 14 : 10),
                   img: SPRITES[(Math.random() * SPRITES.length) | 0] });
    }
    if (parts.length > MAX) parts.splice(0, parts.length - MAX);
  }

  function frame() {
    raf = 0;
    if (moved) {
      moved = false;
      spot.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
      if (lx !== null) {
        const d = Math.hypot(mx - lx, my - ly);
        const n = Math.min(Math.ceil(d / 18), 4);
        for (let k = 1; k <= n; k++) spawn(lx + ((mx - lx) * k) / n, ly + ((my - ly) * k) / n, 1, false);
      }
      lx = mx; ly = my;
      if (hoverCard) {
        const r = hoverCard.getBoundingClientRect();
        hoverCard.style.setProperty("--cx", `${mx - r.left}px`);
        hoverCard.style.setProperty("--cy", `${my - r.top}px`);
      }
    }
    if (burst) { spawn(burst[0], burst[1], 26, true); burst = null; }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let j = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.95; p.vy = p.vy * 0.95 + 0.03; p.life -= p.decay;
      if (p.life <= 0) continue;
      parts[j++] = p;
      const s = p.size * (0.5 + p.life * 0.5);
      ctx.globalAlpha = p.life;
      ctx.drawImage(p.img, p.x - s / 2, p.y - s / 2, s, s);
    }
    parts.length = j;
    ctx.globalAlpha = 1;
    if (parts.length) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  addEventListener("pointermove", e => {
    mx = e.clientX; my = e.clientY; moved = true;
    hoverCard = e.target.closest ? e.target.closest(".card") : null;
    kick();
  }, { passive: true });
  addEventListener("pointerdown", e => { burst = [e.clientX, e.clientY]; kick(); }, { passive: true });
  document.addEventListener("pointerleave", () => { lx = null; });
})();
