(() => {
  "use strict";
  // Your own videos: drive-videos.js (built from the shared Drive folder by tools/sync_drive.py) plus videos.js
  // (added by hand, wins for the same date). A shared Google Drive link or file id per game date.
  const MY_VIDEOS = { ...(window.DRIVE_VIDEOS || {}), ...(window.MY_VIDEOS || {}) };
  const driveId = v => {
    const s = String((v && (v.drive || v)) || "").trim();
    if (s.includes("://") && !/^https:\/\/(drive|docs)\.google\.com\//.test(s)) return "";   // Google Drive links only
    const m = s.match(/\/file\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/) || s.match(/^([\w-]{20,})$/);
    return m ? m[1] : "";
  };
  // A game with a valid Drive link becomes a free full game that plays in the details window; anything else is skipped.
  const myVideo = date => {
    const v = MY_VIDEOS[date]; if (!v) return null;
    const id = driveId(v);
    if (!id) { console.warn(`videos.js: "${date}" skipped: it needs a Google Drive share link (https://drive.google.com/file/d/…).`); return null; }
    return { id };
  };
  const GAMES = (window.GAMES || []).map(g => ({
    ...g,
    mine: myVideo(g.date),
    get free() { return this.src === "youtube" || !!this.mine; },
    result: g.result || (g.bills > g.them ? "W" : g.bills < g.them ? "L" : "T"),
    key: g.date || g.title,
    post: g.type !== "regular",
    haystack: [g.title, g.opp, g.fr, g.label, g.season, g.summary || "", g.src === "youtube" || MY_VIDEOS[g.date] ? "free full game" : "nfl+ nflplus",
               g.hl ? "highlights" : "", ...g.players].join(" ").toLowerCase()
  }));

  const $ = id => document.getElementById(id);
  const el = { q: $("q"), season: $("season"), opp: $("opp"), player: $("player"), type: $("type"), avail: $("avail"),
               result: $("result"), loc: $("loc"), col: $("col"), grid: $("grid"), count: $("count"), stats: $("stats"), more: $("more") };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const LOC = { home: "Home", away: "Away", neutral: "Neutral site" };
  const DEFAULTS = { sort: "desc" };
  const PAGE = 48;
  let shown = PAGE;
  const uniq = arr => [...new Set(arr)];
  const BY_KEY = new Map(GAMES.map(g => [g.key, g]));
  const LAST_SEASON = Math.max(...GAMES.map(g => g.season));

  // ---- my list: favorites + watched, kept in this browser only ----
  const LS = "brv-mine";
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { /* private mode */ }
  const favs = new Set(saved.fav || []);
  const saveMine = () => { try { localStorage.setItem(LS, JSON.stringify({ fav: [...favs] })); } catch (e) { /* full or blocked */ } };

  // ---- collections (collections.js): a rule or a hand-picked list of dates ----
  const COLS = (window.COLLECTIONS || []).map(c => ({ ...c, test: c.rule || (g => (c.dates || []).includes(g.date)) }));
  const COL = Object.fromEntries(COLS.map(c => [c.id, c]));

  // ---- season headers: regular-season record and how the season ended (complete seasons since 2009) ----
  const SEASON = {};
  uniq(GAMES.map(g => g.season)).forEach(s => {
    if (s < 2009) { SEASON[s] = ""; return; }
    const gs = GAMES.filter(g => g.season === s).sort((a, b) => a.date.localeCompare(b.date));
    const reg = gs.filter(g => g.type === "regular");
    const n = r => reg.filter(g => g.result === r).length;
    const rec = `${n("W")}–${n("L")}${n("T") ? "–" + n("T") : ""}`;
    const post = gs.filter(g => g.post), last = post[post.length - 1];
    let end = "";
    if (last) end = last.result === "L" ? `Lost ${last.label}` : last.type === "superbowl" ? "Won the Super Bowl" : `Won ${last.label}`;
    else if (s < LAST_SEASON) end = "Missed playoffs";
    SEASON[s] = end ? `${rec} · ${end}` : rec;
  });
  const collapsed = new Set();

  // ---- populate dropdowns ----
  const countBy = fn => GAMES.reduce((m, g) => { [].concat(fn(g)).forEach(k => (m[k] = (m[k] || 0) + 1)); return m; }, {});
  const fill = (sel, counts, order) => order.forEach(v =>
    sel.insertAdjacentHTML("beforeend", `<option value="${esc(v)}" data-count="${counts[v]}">${esc(v)}</option>`));
  const sc = countBy(g => g.season), oc = countBy(g => g.fr), pc = countBy(g => g.players);
  fill(el.season, sc, Object.keys(sc).sort((a, b) => b - a));
  fill(el.opp, oc, Object.keys(oc).sort());
  fill(el.player, pc, Object.keys(pc).sort((a, b) => pc[b] - pc[a] || a.localeCompare(b)));   // most replays first
  COLS.forEach(c => el.col.insertAdjacentHTML("beforeend",
    `<option value="${esc(c.id)}" data-count="${GAMES.filter(c.test).length}">${esc(c.name)}</option>`));

  // ---- filter state: every filter but Sort is multi-select (a game matches if it fits ANY picked value) ----
  const MULTI = ["season", "opp", "player", "type", "avail", "result", "loc"];
  const state = { q: "", sort: DEFAULTS.sort, col: "", group: true, fav: false };
  MULTI.forEach(k => (state[k] = new Set()));
  const params = new URLSearchParams(location.search);
  state.q = params.get("q") || ""; el.q.value = state.q;
  if (["asc", "desc"].includes(params.get("sort"))) state.sort = params.get("sort");
  MULTI.forEach(k => (params.get(k) || "").split(",").filter(Boolean).forEach(v => state[k].add(v)));
  if (COL[params.get("col")]) state.col = params.get("col");
  if (params.get("group") === "0") state.group = false;
  if (params.get("fav") === "1" || params.get("mine") === "fav") state.fav = true;

  // ---- custom dropdowns (built from the <select> markup, which is then removed) ----
  const OPT_ICONS = { youtube: "▶", highlights: "HL", nflplus: "+", W: "W", L: "L", NC: "NC", home: "⌂", away: "✈", neutral: "◎", regular: "▤", post: "★", superbowl: "🏆" };
  const CHECK = `<svg width="14" height="14" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const dropdowns = [];
  const mq = matchMedia("(max-width: 720px)");
  const sheetMode = () => mq.matches;
  let openDD = null;
  const ddBackdrop = $("dd-backdrop");
  function enhance(sel) {
    const key = sel.id, multi = MULTI.includes(key);
    // A <label> forwards clicks to the first form control inside it, which re-opened the native list. Use a <div>.
    const lab = sel.closest(".field"), field = document.createElement("div");
    field.className = lab.className + (multi ? " multi" : "");
    const labelText = lab.querySelector("span").textContent;
    field.innerHTML = `<span id="lbl-${key}">${esc(labelText)}</span>`;
    const opts = [...sel.options].map(o => ({ value: o.value, text: o.textContent, count: o.dataset.count }));
    const textOf = v => (opts.find(o => o.value === v) || {}).text || v;
    lab.replaceWith(field);
    const searchable = opts.length > 12;
    const dd = document.createElement("div");
    dd.className = "dd";
    dd.innerHTML = `
      <button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="lbl-${key} val-${key}">
        <span class="dd-ph" aria-hidden="true">${esc(labelText)}</span><span class="dd-val" id="val-${key}"></span><span class="dd-n"></span><span class="dd-x" aria-label="Reset ${esc(labelText)}" title="Reset"><svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></span>
        <svg class="dd-chev" width="12" height="8" viewBox="0 0 12 8"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
      </button>
      <div class="dd-panel" hidden>
        <div class="dd-head" aria-hidden="true">${esc(labelText)}</div>
        ${searchable ? `<div class="dd-search"><svg width="14" height="14" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2"/></svg><input type="text" placeholder="Search ${esc(labelText.toLowerCase())}…" autocomplete="off" aria-label="Search ${esc(labelText.toLowerCase())}"></div>` : ""}
        <ul class="dd-list" role="listbox" ${multi ? 'aria-multiselectable="true"' : ""} aria-labelledby="lbl-${key}">
          ${opts.map(o => `
          <li role="option" class="dd-opt${o.value ? "" : " dd-all"}" data-v="${esc(o.value)}" data-t="${esc(o.text.toLowerCase())}">
            ${multi ? `<span class="dd-box">${CHECK}</span>` : ""}
            ${OPT_ICONS[o.value] ? `<span class="dd-ico ico-${esc(o.value)}">${OPT_ICONS[o.value]}</span>` : ""}
            <span class="dd-text">${esc(o.text)}</span>
            ${o.count ? `<span class="dd-count">${o.count}</span>` : ""}
            ${multi ? "" : `<span class="dd-check">${CHECK}</span>`}
          </li>`).join("")}
          <li class="dd-empty" hidden>No matches</li>
        </ul>
        ${multi ? `<div class="dd-foot"><span class="dd-sum"></span><button type="button" class="dd-clear">Clear</button><button type="button" class="dd-done">Done</button></div>` : ""}
      </div>`;
    field.appendChild(dd);
    const btn = dd.querySelector(".dd-btn"), panel = dd.querySelector(".dd-panel"), ul = dd.querySelector(".dd-list");
    const input = dd.querySelector(".dd-search input"), valEl = dd.querySelector(".dd-val"), nEl = dd.querySelector(".dd-n");
    const items = [...ul.querySelectorAll(".dd-opt")];
    let hi = -1;

    const visible = () => items.filter(li => !li.hidden);
    const isSel = v => multi ? (v === "" ? state[key].size === 0 : state[key].has(v)) : state[key] === v;
    function highlight(idx) {
      const v = visible(); if (!v.length) return;
      hi = (idx + v.length) % v.length;
      items.forEach(li => li.classList.remove("hi"));
      v[hi].classList.add("hi"); v[hi].scrollIntoView({ block: "nearest" });
    }
    function sync() {
      let active;
      if (multi) {
        const picked = opts.filter(o => o.value && state[key].has(o.value));   // keep list order
        active = picked.length > 0;
        valEl.textContent = active ? picked[0].text : opts[0].text;
        nEl.textContent = picked.length > 1 ? `+${picked.length - 1}` : "";
        btn.title = picked.map(o => o.text).join(", ");
        const sum = dd.querySelector(".dd-sum"); if (sum) sum.textContent = active ? `${picked.length} selected` : "Pick one or more";
      } else {
        active = state[key] !== (DEFAULTS[key] || "");
        valEl.textContent = textOf(state[key]); nEl.textContent = "";
      }
      field.classList.toggle("is-active", active);
      items.forEach(li => li.setAttribute("aria-selected", isSel(li.dataset.v)));
    }
    function open() {
      if (openDD && openDD !== api) openDD.close();
      openDD = api; dd.classList.add("open"); panel.hidden = false; btn.setAttribute("aria-expanded", "true");
      if (sheetMode()) {                                             // phone: the list slides up from the bottom
        ul.style.maxHeight = ""; dd.classList.remove("up", "right");
        ddBackdrop.hidden = false; document.documentElement.classList.add("dd-lock");
        if (input) { input.value = ""; filter(""); }                 // no auto-focus: it would pop the keyboard
        const c0 = visible().findIndex(li => isSel(li.dataset.v)); highlight(c0 < 0 ? 0 : c0);
        return;
      }
      const r = btn.getBoundingClientRect();
      const below = innerHeight - r.bottom - 12, above = r.top - 12;
      const up = below < 320 && above > below;
      dd.classList.toggle("up", up);
      const chrome = (input ? 52 : 0) + (multi ? 52 : 0) + 16;      // search + footer + padding
      ul.style.maxHeight = `${Math.max(150, Math.min(320, (up ? above : below) - chrome))}px`;
      const pr = panel.getBoundingClientRect();                      // measure, then trim any remaining overflow
      const over = up ? 8 - pr.top : pr.bottom - (innerHeight - 8);
      if (over > 0) ul.style.maxHeight = `${Math.max(150, ul.getBoundingClientRect().height - over)}px`;
      dd.classList.remove("right");
      if (panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) dd.classList.add("right");
      if (input) { input.value = ""; filter(""); input.focus(); }
      const cur = visible().findIndex(li => isSel(li.dataset.v));
      highlight(cur < 0 ? 0 : cur);
      if (!input) ul.focus?.();
    }
    function close(refocus) {
      dd.classList.remove("open"); panel.hidden = true; btn.setAttribute("aria-expanded", "false");
      if (openDD === api) openDD = null;
      ddBackdrop.hidden = true; document.documentElement.classList.remove("dd-lock");
      if (refocus) btn.focus({ preventScroll: true });
    }
    function reset() { if (multi) state[key].clear(); else state[key] = DEFAULTS[key] || ""; render(); }
    function choose(v) {
      if (!multi) { state[key] = v; render(); close(true); return; }
      if (v === "") state[key].clear();
      else state[key].has(v) ? state[key].delete(v) : state[key].add(v);
      render();                                   // multi: stay open so more can be picked
    }
    function filter(q) {
      q = q.trim().toLowerCase();
      items.forEach(li => (li.hidden = !!q && (li.classList.contains("dd-all") || !li.dataset.t.includes(q))));
      ul.querySelector(".dd-empty").hidden = visible().length > 0;
      highlight(0);
    }
    btn.addEventListener("click", e => {
      if (e.target.closest(".dd-x")) { e.stopPropagation(); reset(); return; }
      dd.classList.contains("open") ? close() : open();
    });
    ul.addEventListener("click", e => { const li = e.target.closest(".dd-opt"); if (li) choose(li.dataset.v); });
    ul.addEventListener("pointermove", e => { const li = e.target.closest(".dd-opt"); if (li && !li.classList.contains("hi")) highlight(visible().indexOf(li)); });
    if (input) input.addEventListener("input", () => filter(input.value));
    dd.querySelector(".dd-clear")?.addEventListener("click", () => { reset(); if (input) input.focus(); });
    dd.querySelector(".dd-done")?.addEventListener("click", () => close(true));
    dd.addEventListener("keydown", e => {
      const isOpen = dd.classList.contains("open");
      if (!isOpen && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key) && e.target === btn) { e.preventDefault(); open(); return; }
      if (!isOpen) return;
      if (e.key === "ArrowDown") { e.preventDefault(); highlight(hi + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); highlight(hi - 1); }
      else if (e.key === "Home" && e.target !== input) { e.preventDefault(); highlight(0); }
      else if (e.key === "End" && e.target !== input) { e.preventDefault(); highlight(visible().length - 1); }
      else if (e.key === "Enter" || (e.key === " " && e.target !== input)) { e.preventDefault(); const v = visible()[hi]; if (v) choose(v.dataset.v); }
      else if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") close();
    });
    const api = { sync, close };
    dropdowns.push(api); sync();
  }
  // The phone backdrop closes on click, not pointerdown, so the tap can't fall through to a card underneath.
  document.addEventListener("pointerdown", e => { if (openDD && !e.target.closest(".dd.open") && e.target !== ddBackdrop) openDD.close(); });
  ddBackdrop.addEventListener("click", () => openDD && openDD.close());
  mq.addEventListener("change", () => openDD && openDD.close());
  const syncDropdowns = () => dropdowns.forEach(d => d.sync());
  document.querySelectorAll(".filters select").forEach(enhance);

  function matches(g, f) {
    const any = (set, test) => set.size === 0 || [...set].some(test);
    if (f.q && !f.q.toLowerCase().split(/\s+/).every(t => g.haystack.includes(t))) return false;
    return any(f.season, v => String(g.season) === v)
      && any(f.opp, v => g.fr === v)
      && any(f.player, v => g.players.includes(v))
      && any(f.type, v => v === "post" ? g.post : g.type === v)
      && any(f.avail, v => v === "youtube" ? g.free : v === "highlights" ? !!g.hl && !g.free : g.src === v)
      && any(f.result, v => g.result === v)
      && any(f.loc, v => g.loc === v)
      && (!f.fav || favs.has(g.key))
      && (!f.col || !COL[f.col] || COL[f.col].test(g));
  }

  function renderStats(list) {
    const w = list.filter(g => g.result === "W").length, l = list.filter(g => g.result === "L").length;
    const t = list.filter(g => g.result === "T").length;
    const seasons = uniq(list.map(g => g.season)).sort((a, b) => a - b);
    const span = seasons.length ? (seasons.length > 1 ? `${seasons[0]}–${seasons[seasons.length - 1]}` : seasons[0]) : "—";
    const items = [
      [list.length, "Replays"],
      [list.filter(g => g.free).length, "Free full games"],
      [list.filter(g => g.hl && !g.free).length, "Free highlights"],
      [list.filter(g => g.post).length, "Playoff games"],
      [`${w}–${l}${t ? "–" + t : ""}`, "Bills record"],
      [seasons.length, `Seasons · ${span}`]
    ];
    el.stats.innerHTML = items.map(([v, lab]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(lab)}</span></div>`).join("");
  }

  const PLAY = `<span class="play"><svg width="20" height="22" viewBox="0 0 20 22"><path d="M0 0l20 11L0 22z" fill="#fff"/></svg></span>`;
  const FLIP = `<svg width="13" height="13" viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 13.7-5.6M20 12a8 8 0 0 1-13.7 5.6M18 2v5h-5M6 22v-5h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const yt = id => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const fmtSecs = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const RESULT_WORD = { W: "Win", L: "Loss", T: "Tie", NC: "No contest" };

  // What the front of the card plays: free full game > free official highlights > NFL+ game page.
  function primary(g) {
    if (g.mine) return { kind: "own", url: "", label: "▶ Watch full game", src: "Free full game" };
    if (g.src === "youtube") return { kind: "full", url: yt(g.id), label: "▶ Watch full game", src: "Free · NFL on YouTube" };
    if (g.hl) return { kind: "hl", url: yt(g.hl.id), label: "▶ Watch highlights", src: "Official highlights · NFL" };
    if (g.plus) return { kind: "plus", url: g.plus, label: "Watch on NFL+", src: "NFL+ Premium" };
    return { kind: "none", url: "", label: "", src: "No replay available" };
  }

  function thumb(g, p) {
    if (p.kind === "own") {
      const away = g.loc === "away";
      const bills = `<img loading="lazy" alt="Bills" src="assets/bills-logo.png">`;
      const opp = `<img loading="lazy" alt="${esc(g.oppShort)}" src="assets/teams/${esc(g.logo)}.png">`;
      return `
        <button type="button" class="thumb matchup mine-thumb ${g.result}" data-play="${esc(g.key)}" aria-label="Watch full game: ${esc(g.title)}">
          <span class="mu-team">${away ? bills : opp}</span>
          <span class="mu-at">${g.loc === "neutral" ? "vs" : "@"}</span>
          <span class="mu-team">${away ? opp : bills}</span>
          ${PLAY}<span class="badge free">FREE FULL GAME</span>
        </button>`;
    }
    const vid = p.kind === "full" ? g.id : p.kind === "hl" ? g.hl.id : null;
    if (vid) return `
        <a class="thumb" href="${p.url}" data-yt="${esc(vid)}" target="_blank" rel="noopener" aria-label="${p.kind === "full" ? "Watch full game" : "Watch highlights"}: ${esc(g.title)}">
          <img loading="lazy" decoding="async" alt="" src="https://i.ytimg.com/vi/${esc(vid)}/maxresdefault.jpg"
               onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(vid)}/hqdefault.jpg'">
          ${PLAY}<span class="badge ${p.kind === "full" ? "free" : "hl"}">${p.kind === "full" ? "FREE FULL GAME" : "HIGHLIGHTS"}</span>
          ${p.kind === "full" ? (g.dur ? `<span class="dur">${esc(g.dur)}</span>` : "") : `<span class="dur">${fmtSecs(g.hl.secs)}</span>`}
        </a>`;
    const away = g.loc === "away";
    const bills = `<img loading="lazy" alt="Bills" src="assets/bills-logo.png">`;
    const opp = `<img loading="lazy" alt="${esc(g.oppShort)}" src="assets/teams/${esc(g.logo)}.png">`;
    const Tag = p.url ? "a" : "div";
    return `
        <${Tag} class="thumb matchup ${g.result}" ${p.url ? `href="${p.url}" target="_blank" rel="noopener" aria-label="${esc(g.title)} replay on NFL+"` : ""}>
          <span class="mu-team">${away ? bills : opp}</span>
          <span class="mu-at">${g.loc === "neutral" ? "vs" : "@"}</span>
          <span class="mu-team">${away ? opp : bills}</span>
          ${p.kind === "plus" ? `<span class="badge plus">NFL+</span>` : ""}
        </${Tag}>`;
  }

  function scoreRow(g) {
    return `<div class="score">
            <span class="wl ${g.result}" title="${RESULT_WORD[g.result]}">${g.result}</span>
            <span>Bills</span><b>${g.bills}</b><span class="dash">–</span><b>${g.them}</b><span>${esc(g.oppShort)}</span>
            ${g.ot ? `<span class="ot">OT</span>` : ""}
          </div>`;
  }

  // Up to two side-by-side buttons, always in the same places: highlights on the left, the full game on the right.
  function buttons(g) {
    const b = [];
    if (g.hl) b.push(`<a class="btn btn-hl" href="${yt(g.hl.id)}" data-yt="${esc(g.hl.id)}" target="_blank" rel="noopener"><svg class="btn-ico" width="11" height="12" viewBox="0 0 20 22" aria-hidden="true"><path d="M0 0l20 11L0 22z" fill="currentColor"/></svg><span class="lbl">Highlights <small>${fmtSecs(g.hl.secs)}</small></span></a>`);
    if (g.mine) b.push(`<button type="button" class="btn btn-free" data-play="${esc(g.key)}"><svg class="btn-ico" width="11" height="12" viewBox="0 0 20 22" aria-hidden="true"><path d="M0 0l20 11L0 22z" fill="currentColor"/></svg><span class="lbl">Full game <small>free</small></span></button>`);
    if (g.src === "youtube" && !g.mine) b.push(`<a class="btn btn-free" href="${yt(g.id)}" data-yt="${esc(g.id)}" target="_blank" rel="noopener"><svg class="btn-ico" width="11" height="12" viewBox="0 0 20 22" aria-hidden="true"><path d="M0 0l20 11L0 22z" fill="currentColor"/></svg><span class="lbl">Full game <small>free</small></span></a>`);
    if (!g.free && g.plus) b.push(`<a class="btn btn-plus" href="${g.plus}" target="_blank" rel="noopener"><span>Full game</span><span class="plus-tag">NFL+</span></a>`);
    return `<div class="btn-row">${b.join("")}</div>`;
  }

  const STAR = `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor"/></svg>`;
  const LINK = `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.2 1.2M14 10a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.2-1.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  const TICK = `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const mineBtns = g => `<span class="mine-btns">
      <button type="button" class="mine fav" data-k="${esc(g.key)}" aria-pressed="${favs.has(g.key)}" aria-label="Favorite" title="Favorite">${STAR}</button>
      <button type="button" class="mine link" data-k="${esc(g.key)}" aria-label="Copy link to this game" title="Copy link to this game">${LINK}</button></span>`;
  const boxLink = g => g.url ? `<a class="alt-link box" href="${esc(g.url)}" target="_blank" rel="noopener">Box score and stats on NFL.com ↗</a>` : "";

  // The card meta skips what the card already shows: the season when it matches the date's year
  // (the card sits under that season), and the opponent when the title names it.
  function cardMeta(g) {
    const parts = [fmtDate(g.date)];
    if (String(g.season) !== g.date.slice(0, 4)) parts.push(`${g.season} season`);
    if (!g.title.includes(g.oppShort)) parts.push(`${g.loc === "away" ? "at" : "vs."} ${esc(g.opp)}`);
    return parts.join(" · ");
  }

  function card(g, i) {
    const p = primary(g);
    const tagCls = g.type === "superbowl" ? "tag sb" : g.post ? "tag post" : "tag";
    const players = g.players.map(x => `<b>${esc(x)}</b>`).join(", ");
    return `
      <article class="card ${p.kind}" data-k="${esc(g.key)}" style="animation-delay:${Math.min(i % PAGE, 12) * 35}ms">
       <div class="card-inner">
        <div class="face front">
          ${thumb(g, p)}
          <button type="button" class="flip-btn" aria-label="Show game details">${FLIP}Details</button>
          <div class="body">
            <div class="tags"><span class="${tagCls}">${esc(g.label)}</span><span class="tag">${LOC[g.loc]}</span>${mineBtns(g)}</div>
            <h3>${esc(g.title)}</h3>
            ${scoreRow(g)}
            <p class="meta">${cardMeta(g)}</p>
            ${g.players.length ? `<p class="players">Key players: ${players}</p>` : ""}
            <div class="actions">${buttons(g)}</div>
          </div>
        </div>
        <div class="face back" inert>
          <div class="back-body">
            <div class="back-head"><span class="when">${esc(g.label)} · ${fmtDate(g.date)}</span>
              <button type="button" class="flip-btn" aria-label="Back to the front of the card">${FLIP}Back</button></div>
            <h3>${esc(g.title)}</h3>
            ${scoreRow(g)}
            ${g.summary ? `<p class="summary">${esc(g.summary)}</p>` : `<p class="summary none">No game summary yet.</p>`}
            <dl class="statline">
              ${g.allen ? `<dt>Josh Allen</dt><dd>${esc(g.allen)}</dd>` : ""}
              ${g.qb ? `<dt>${esc(g.qb.split(":")[0])}</dt><dd>${esc(g.qb.split(":").slice(1).join(":").trim() || "")}</dd>` : ""}
              <dt>Result</dt><dd>${RESULT_WORD[g.result]}${g.ot ? " (OT)" : ""}, ${g.bills}–${g.them}</dd>
              <dt>Where</dt><dd>${g.loc === "away" ? "at" : "vs."} ${esc(g.opp)}${g.loc === "neutral" ? " (neutral site)" : ""}</dd>
              ${g.players.length ? `<dt>Key players</dt><dd>${esc(g.players.join(", "))}</dd>` : ""}
            </dl>
            ${boxLink(g)}
            <div class="actions">${buttons(g)}</div>
          </div>
        </div>
       </div>
      </article>`;
  }

  // Flip: the Details/Back buttons, or a click on the card body that isn't a link.
  function toggleFav(k) {
    favs.has(k) ? favs.delete(k) : favs.add(k);
    saveMine();
    document.querySelectorAll(`.mine.fav[data-k="${CSS.escape(k)}"]`).forEach(b => b.setAttribute("aria-pressed", favs.has(k)));
    favCount();
  }
  const favCount = () => { $("favn").textContent = favs.size || ""; };
  // Copy a link that opens this game's details (share sheet on phones).
  async function copyGameLink(k, btn) {
    const url = `${location.origin}${location.pathname}?game=${encodeURIComponent(k)}`, g = BY_KEY.get(k);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title: g ? g.title : document.title, url }); } catch (e) { /* cancelled */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); } catch (e) { prompt("Copy this link:", url); return; }
    btn.innerHTML = TICK; btn.classList.add("done"); btn.title = "Link copied";
    setTimeout(() => { btn.innerHTML = LINK; btn.classList.remove("done"); btn.title = "Copy link to this game"; }, 1600);
  }
  function mineClick(m) {
    if (m.classList.contains("fav")) toggleFav(m.dataset.k); else copyGameLink(m.dataset.k, m);
  }
  el.grid.addEventListener("click", e => {
    const head = e.target.closest(".season-head");
    if (head) { const s = +head.dataset.season; collapsed.has(s) ? collapsed.delete(s) : collapsed.add(s); render(true); return; }
    const m = e.target.closest(".mine");
    if (m) { mineClick(m); return; }
    const pl = e.target.closest("[data-play]");
    if (pl) { openGame(BY_KEY.get(pl.dataset.play)); return; }
    const c = e.target.closest(".card"); if (!c) return;
    const viaBtn = e.target.closest(".flip-btn");
    if (!viaBtn && (e.target.closest("a, button") || !e.target.closest(".face.front .body, .face.back"))) return;
    const flipped = c.classList.toggle("flipped");
    c.querySelector(".front").inert = flipped;
    c.querySelector(".back").inert = !flipped;
    if (viaBtn) c.querySelector(flipped ? ".back .flip-btn" : ".front .flip-btn").focus({ preventScroll: true });
  });

  let list = [], rows = [];
  const buildRows = () => {
    if (!state.group) return list.map(g => ({ g }));
    const out = []; let s = null;
    for (const g of list) {
      if (g.season !== s) { s = g.season; out.push({ head: s }); }
      if (!collapsed.has(s)) out.push({ g });
    }
    return out;
  };
  const CHEV = `<svg class="sh-chev" width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
  function seasonHead(s) {
    const n = list.filter(g => g.season === s).length, open = !collapsed.has(s);
    return `<button type="button" class="season-head" data-season="${s}" aria-expanded="${open}">
      <span class="sh-year">${s}</span>${SEASON[s] ? `<span class="sh-rec">${esc(SEASON[s])}</span>` : ""}
      <span class="sh-n">${n} ${n === 1 ? "game" : "games"}</span>${CHEV}</button>`;
  }
  let gi = 0;   // card counter for the staggered entrance
  const rowHtml = r => r.head ? seasonHead(r.head) : card(r.g, gi++);
  function moreLabel() {
    const left = rows.slice(shown).filter(r => r.g).length;
    el.more.hidden = rows.length <= shown;
    el.more.textContent = left ? `Show more (${left} left)` : "Show more seasons";
  }
  function updateURL() {
    const f = state, p = new URLSearchParams();
    if (f.q) p.set("q", f.q);
    MULTI.forEach(k => { if (f[k].size) p.set(k, [...f[k]].join(",")); });
    if (f.sort !== DEFAULTS.sort) p.set("sort", f.sort);
    if (f.col) p.set("col", f.col);
    if (f.fav) p.set("fav", "1");
    if (!f.group) p.set("group", "0");
    if (f.game) p.set("game", f.game);
    history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
  }
  function render(keepPage) {
    const f = state;
    syncDropdowns();
    if (!keepPage) shown = PAGE;
    list = GAMES.filter(g => matches(g, f)).sort((a, b) => (f.sort === "asc" ? 1 : -1) * a.date.localeCompare(b.date));
    renderStats(list);
    const active = f.q || f.col || f.fav || MULTI.some(k => f[k].size);
    const order = f.sort === "asc" ? "oldest" : "newest";
    const col = COL[f.col];
    el.count.textContent = (col ? `${col.name}: ${col.desc} ` : "") + (f.fav && !list.length ? "No favorites yet: tap the ★ on a game to add it. " : "") + (active ? `Showing ${list.length} of ${GAMES.length} replays, ${order} first`
                                  : `Showing all ${GAMES.length} replays, ${order} first`);
    rows = buildRows(); gi = 0;
    el.grid.innerHTML = list.length ? rows.slice(0, shown).map(rowHtml).join("")
      : `<div class="empty">No replays match those filters. <br>Try clearing one or two.</div>`;
    moreLabel();
    $("group").setAttribute("aria-pressed", f.group);
    $("favs").setAttribute("aria-pressed", f.fav);
    $("sort").querySelector("span").textContent = f.sort === "asc" ? "Oldest first" : "Newest first";
    const nf = MULTI.reduce((n, k) => n + f[k].size, 0) + (f.col ? 1 : 0);
    $("fab-n").textContent = nf || "";
    document.querySelector(".filters").classList.toggle("has-active", !!(nf || f.q));
    $("fab").setAttribute("aria-label", nf ? `Filters, ${nf} active` : "Filters");
    $("sheet-apply").textContent = list.length ? `Show ${list.length} replay${list.length === 1 ? "" : "s"}` : "No matches";
    updateURL();
  }

  el.more.addEventListener("click", () => {
    const from = shown; shown += PAGE; gi = 0;
    el.grid.insertAdjacentHTML("beforeend", rows.slice(from, shown).map(rowHtml).join(""));
    moreLabel();
  });
  let t;
  el.q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { state.q = el.q.value.trim(); render(); }, 120); });
  $("clear").addEventListener("click", () => {
    MULTI.forEach(k => state[k].clear()); state.q = ""; el.q.value = ""; state.col = ""; state.fav = false; render();
  });
  $("sheet-clear").addEventListener("click", () => { MULTI.forEach(k => state[k].clear()); state.col = ""; render(); });

  // ---- toolbar: group by season, favorites, sort, surprise me ----
  $("group").addEventListener("click", () => { state.group = !state.group; render(); });
  $("favs").addEventListener("click", () => { state.fav = !state.fav; render(); });
  $("sort").addEventListener("click", () => { state.sort = state.sort === "asc" ? "desc" : "asc"; render(); });
  favCount();
  $("surprise").addEventListener("click", () => {
    const pool = list.length ? list : GAMES;
    const g = pool[Math.floor(Math.random() * pool.length)];
    openGame(g);
  });

  // ---- game details dialog (Surprise me, ?game= links). Videos open on YouTube: the NFL blocks playing them on other sites. ----
  const modal = $("modal"), mVideo = $("m-video"), mBody = $("m-body");
  let modalGame = null, backStep = false;
  function openGame(g) {
    if (!g) return;
    modalGame = g;
    const tagCls = g.type === "superbowl" ? "tag sb" : g.post ? "tag post" : "tag";
    mBody.innerHTML = `
      <div class="tags"><span class="${tagCls}">${esc(g.label)}</span><span class="tag">${LOC[g.loc]}</span>${mineBtns(g)}</div>
      <h2 id="m-title">${esc(g.title)}</h2>
      ${scoreRow(g)}
      <p class="meta">${fmtDate(g.date)} · ${g.season} season · ${g.loc === "away" ? "at" : "vs."} ${esc(g.opp)}</p>
      ${g.summary ? `<p class="summary">${esc(g.summary)}</p>` : ""}
      <div class="actions">${buttons(g)}</div>
      ${g.url ? `<p class="m-links">${boxLink(g)}</p>` : ""}`;
    if (!modal.open) {
      modal.showModal(); document.documentElement.classList.add("modal-lock");
      // An extra history step, so the phone's back button / swipe-back closes the player instead of leaving the site.
      if (!backStep) { history.pushState(null, "", location.href); backStep = true; }
    }
    mVideo.innerHTML = g.mine                                           // your Drive video plays here, in Google Drive's player
      ? `<iframe class="m-drive" src="https://drive.google.com/file/d/${encodeURIComponent(g.mine.id)}/preview" title="Full game: ${esc(g.title)}"
           allow="autoplay; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>`
      : thumb(g, primary(g));
    modal.querySelector(".m-box").classList.toggle("has-drive", !!g.mine);
    modal.querySelector(".m-box").focus({ preventScroll: true });
    state.game = g.key; updateURL();
  }
  modal.addEventListener("click", e => {
    if (e.target === modal) { closeModal(); return; }                 // backdrop
    const m = e.target.closest(".mine");
    if (m) mineClick(m);
  });
  // Stop any playing video the moment the window closes, and tidy up right away (the close event can arrive late, or not at all).
  function closeModal() { modal.close(); afterClose(); }
  function afterClose() {
    if (modal.open) return;                // reopened before a late close event: keep the new game
    mVideo.innerHTML = ""; modalGame = null;
    document.documentElement.classList.remove("modal-lock");
    delete state.game; updateURL();
    if (backStep) { backStep = false; history.back(); }      // closed by tap-off or Esc: drop the extra history step
  }
  // Back button / swipe-back: close the player (its history step is already used up).
  window.addEventListener("popstate", () => {
    backStep = false;
    if (modal.open) closeModal(); else updateURL();
  });
  modal.addEventListener("cancel", e => { e.preventDefault(); closeModal(); });   // Esc
  modal.addEventListener("close", afterClose);

  // ---- next game: countdown to the next Bills kickoff (games.js UPCOMING) ----
  const nextEl = $("next");
  const HOUR = 36e5;
  let nextTimer = 0, lastNext = "";
  function renderNext() {
    const now = Date.now();
    const u = (window.UPCOMING || []).find(x => Date.parse(x.kick) + 4 * HOUR > now);
    if (!u) { nextEl.hidden = true; clearInterval(nextTimer); return; }
    const kick = Date.parse(u.kick), live = now >= kick;
    const when = new Date(kick).toLocaleString("en-US", u.timeTbd ? { weekday: "short", month: "short", day: "numeric" }
      : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    const away = u.loc === "away";
    const bills = `<img alt="Bills" src="assets/bills-logo.png">`, opp = `<img alt="${esc(u.oppShort)}" src="assets/teams/${esc(u.logo)}.png">`;
    let cd;
    if (live) cd = `<span class="nx-live">Live now</span>`;
    else {
      const t = kick - now, d = Math.floor(t / 864e5), h = Math.floor(t / HOUR) % 24, m = Math.floor(t / 6e4) % 60, sec = Math.floor(t / 1e3) % 60;
      const part = (v, l) => `<span><b>${String(v).padStart(2, "0")}</b>${l}</span>`;
      cd = (d ? part(d, "d") : "") + part(h, "h") + part(m, "m") + (d ? "" : part(sec, "s"));
    }
    const html = `
      <div class="nx-teams">${away ? bills : opp}<span>${u.loc === "neutral" ? "vs" : "@"}</span>${away ? opp : bills}</div>
      <div class="nx-text"><span class="nx-lbl">Next game · ${esc(u.label)}</span>
        <b>Bills ${away ? "at" : "vs."} ${esc(u.oppShort)}</b>
        <span class="nx-when">${esc(when)}${u.timeTbd ? " · time TBD" : ""}${u.stadium ? ` · ${esc(u.stadium)}` : ""}</span></div>
      <div class="nx-cd" aria-label="${live ? "Live now" : "Countdown to kickoff"}">${cd}</div>`;
    if (html !== lastNext) { nextEl.innerHTML = html; lastNext = html; }
    nextEl.hidden = false;
  }
  renderNext();
  nextTimer = setInterval(() => { if (!document.hidden) renderNext(); }, 1000);

  // ---- installable app: cache the page so it opens offline ----
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // ---- phone: floating Filters button opens the filter pills in a bottom sheet ----
  const sheet = $("sheet"), fab = $("fab"), backdrop = $("sheet-backdrop");
  function openSheet() {
    sheet.classList.add("open"); backdrop.hidden = false;
    sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true");
    fab.setAttribute("aria-expanded", "true"); document.documentElement.classList.add("sheet-lock");
    $("sheet-close").focus({ preventScroll: true });
  }
  function closeSheet(refocus = true) {
    if (!sheet.classList.contains("open")) return;
    if (openDD) openDD.close();
    sheet.classList.remove("open"); backdrop.hidden = true;
    sheet.removeAttribute("role"); sheet.removeAttribute("aria-modal");
    fab.setAttribute("aria-expanded", "false"); document.documentElement.classList.remove("sheet-lock");
    if (refocus) fab.focus({ preventScroll: true });
  }
  fab.addEventListener("click", openSheet);
  // It sits over the cards, so it gets out of the way while you scroll down and comes back when you scroll up.
  let lastY = scrollY, fabTick = false;
  addEventListener("scroll", () => {
    if (fabTick) return; fabTick = true;
    requestAnimationFrame(() => {
      const y = scrollY, nearEnd = innerHeight + y > document.documentElement.scrollHeight - 120;
      if (Math.abs(y - lastY) > 6) { fab.classList.toggle("away", y > lastY && y > 200 && !nearEnd); lastY = y; }
      fabTick = false;
    });
  }, { passive: true });
  // Drag the sheet's top bar down to close it; a short drag springs back.
  const sheetHead = sheet.querySelector(".sheet-head");
  let drag = null;
  sheetHead.addEventListener("pointerdown", e => {
    if (!sheet.classList.contains("open") || e.target.closest("button")) return;
    drag = { y: e.clientY, t: performance.now(), dy: 0 };
    try { sheetHead.setPointerCapture(e.pointerId); } catch {}
    sheet.style.transition = "none";
  });
  sheetHead.addEventListener("pointermove", e => {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    sheet.style.transform = `translateY(${drag.dy}px)`;
  });
  const endDrag = () => {
    if (!drag) return;
    const speed = drag.dy / Math.max(1, performance.now() - drag.t);   // px per ms
    const close = drag.dy > Math.min(120, sheet.offsetHeight * 0.25) || speed > 0.6;
    drag = null;
    sheet.style.transition = ""; sheet.style.transform = "";        // the CSS transition carries it from here
    if (close) closeSheet();
  };
  sheetHead.addEventListener("pointerup", endDrag);
  sheetHead.addEventListener("pointercancel", endDrag);
  $("sheet-close").addEventListener("click", () => closeSheet());
  backdrop.addEventListener("click", () => closeSheet());
  $("sheet-apply").addEventListener("click", () => { closeSheet(); el.count.scrollIntoView({ behavior: "smooth", block: "start" }); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !e.defaultPrevented && sheet.classList.contains("open")) closeSheet(); });
  mq.addEventListener("change", () => closeSheet(false));

  render();
  if (params.get("game") && BY_KEY.get(params.get("game"))) {
    const g = BY_KEY.get(params.get("game"));
    openGame(g);
  }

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
