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
  const countBy = fn => GAMES.reduce((m, g) => { [].concat(fn(g)).forEach(k => (m[k] = (m[k] || 0) + 1)); return m; }, {});
  const fill = (sel, counts, order) => order.forEach(v =>
    sel.insertAdjacentHTML("beforeend", `<option value="${esc(v)}" data-count="${counts[v]}">${esc(v)}</option>`));
  const sc = countBy(g => g.season), oc = countBy(g => g.fr), pc = countBy(g => g.players);
  fill(el.season, sc, Object.keys(sc).sort((a, b) => b - a));
  fill(el.opp, oc, Object.keys(oc).sort());
  fill(el.player, pc, Object.keys(pc).sort((a, b) => pc[b] - pc[a] || a.localeCompare(b)));   // most replays first

  // ---- custom dropdowns: the native <select> stays the source of truth (hidden), this is the skin ----
  const OPT_ICONS = { youtube: "▶", nflplus: "+", W: "W", L: "L", home: "⌂", away: "✈", neutral: "◎", regular: "▤", post: "★", superbowl: "🏆" };
  const dropdowns = [];
  let openDD = null;
  function enhance(sel) {
    const field = sel.closest(".field");
    const searchable = sel.options.length > 12;
    sel.classList.add("native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    const dd = document.createElement("div");
    dd.className = "dd";
    dd.innerHTML = `
      <button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false">
        <span class="dd-val"></span><span class="dd-x" role="button" aria-label="Reset" title="Reset">×</span>
        <svg class="dd-chev" width="12" height="8" viewBox="0 0 12 8"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
      </button>
      <div class="dd-panel" role="listbox" hidden>
        ${searchable ? `<div class="dd-search"><svg width="14" height="14" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2"/></svg><input type="text" placeholder="Search ${esc(field.querySelector("span").textContent.toLowerCase())}…" autocomplete="off"></div>` : ""}
        <ul class="dd-list"></ul>
      </div>`;
    field.appendChild(dd);
    const btn = dd.querySelector(".dd-btn"), panel = dd.querySelector(".dd-panel"), ul = dd.querySelector(".dd-list");
    const input = dd.querySelector(".dd-search input"), valEl = dd.querySelector(".dd-val");
    const def = DEFAULTS[sel.id] || "";
    const opts = [...sel.options].map((o, i) => ({ value: o.value, text: o.textContent, count: o.dataset.count, i }));
    ul.innerHTML = opts.map(o => `
      <li role="option" class="dd-opt" data-v="${esc(o.value)}" data-t="${esc(o.text.toLowerCase())}">
        ${OPT_ICONS[o.value] ? `<span class="dd-ico ico-${esc(o.value)}">${OPT_ICONS[o.value]}</span>` : ""}
        <span class="dd-text">${esc(o.text)}</span>
        ${o.count ? `<span class="dd-count">${o.count}</span>` : ""}
        <svg class="dd-check" width="14" height="14" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </li>`).join("") + `<li class="dd-empty" hidden>No matches</li>`;
    const items = [...ul.querySelectorAll(".dd-opt")];
    let hi = -1;

    const visible = () => items.filter(li => !li.hidden);
    function highlight(idx) {
      const v = visible(); if (!v.length) return;
      hi = (idx + v.length) % v.length;
      items.forEach(li => li.classList.remove("hi"));
      v[hi].classList.add("hi"); v[hi].scrollIntoView({ block: "nearest" });
    }
    function sync() {
      const o = sel.options[sel.selectedIndex];
      valEl.textContent = o ? o.textContent : "";
      const active = sel.value !== def;
      field.classList.toggle("is-active", active);
      items.forEach(li => li.setAttribute("aria-selected", li.dataset.v === sel.value));
    }
    function open() {
      if (openDD && openDD !== api) openDD.close();
      openDD = api; dd.classList.add("open"); panel.hidden = false; btn.setAttribute("aria-expanded", "true");
      const r = btn.getBoundingClientRect();
      dd.classList.toggle("up", innerHeight - r.bottom < 300 && r.top > innerHeight - r.bottom);
      dd.classList.remove("right");
      if (panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) dd.classList.add("right");
      if (input) { input.value = ""; filter(""); input.focus(); }
      const cur = visible().findIndex(li => li.dataset.v === sel.value);
      highlight(cur < 0 ? 0 : cur);
    }
    function close(refocus) {
      dd.classList.remove("open"); panel.hidden = true; btn.setAttribute("aria-expanded", "false");
      if (openDD === api) openDD = null;
      if (refocus) btn.focus();
    }
    function choose(v) {
      if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change")); }
      sync(); close(true);
    }
    function filter(q) {
      q = q.trim().toLowerCase();
      items.forEach(li => (li.hidden = q && !li.dataset.t.includes(q)));
      ul.querySelector(".dd-empty").hidden = visible().length > 0;
      highlight(0);
    }
    btn.addEventListener("click", e => {
      if (e.target.closest(".dd-x")) { e.stopPropagation(); choose(def); return; }
      dd.classList.contains("open") ? close() : open();
    });
    ul.addEventListener("click", e => { const li = e.target.closest(".dd-opt"); if (li) choose(li.dataset.v); });
    ul.addEventListener("pointermove", e => { const li = e.target.closest(".dd-opt"); if (li) highlight(visible().indexOf(li)); });
    if (input) input.addEventListener("input", () => filter(input.value));
    dd.addEventListener("keydown", e => {
      const isOpen = dd.classList.contains("open");
      if (!isOpen && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key) && e.target === btn) { e.preventDefault(); open(); return; }
      if (!isOpen) return;
      if (e.key === "ArrowDown") { e.preventDefault(); highlight(hi + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); highlight(hi - 1); }
      else if (e.key === "Home") { e.preventDefault(); highlight(0); }
      else if (e.key === "End") { e.preventDefault(); highlight(visible().length - 1); }
      else if (e.key === "Enter") { e.preventDefault(); const v = visible()[hi]; if (v) choose(v.dataset.v); }
      else if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") close();
    });
    const api = { sync, close };
    dropdowns.push(api); sync();
  }
  document.addEventListener("pointerdown", e => { if (openDD && !e.target.closest(".dd.open")) openDD.close(); });
  const syncDropdowns = () => dropdowns.forEach(d => d.sync());

  // ---- URL state (shareable filters) ----
  const KEYS = ["q", "season", "opp", "player", "type", "avail", "result", "loc", "sort"];
  const params = new URLSearchParams(location.search);
  KEYS.forEach(k => { el[k].value = params.has(k) ? params.get(k) : (DEFAULTS[k] || ""); });
  document.querySelectorAll(".filters select").forEach(enhance);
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
    syncDropdowns();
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
