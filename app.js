(() => {
  "use strict";
  const GAMES = (window.GAMES || []).map(g => ({
    ...g,
    result: g.result || (g.bills > g.them ? "W" : g.bills < g.them ? "L" : "T"),
    post: g.type !== "regular",
    haystack: [g.title, g.opp, g.fr, g.label, g.season, g.summary || "", g.src === "youtube" ? "free youtube full game" : "nfl+ nflplus",
               g.hl ? "highlights" : "", ...g.players].join(" ").toLowerCase()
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

  // ---- filter state: every filter but Sort is multi-select (a game matches if it fits ANY picked value) ----
  const MULTI = ["season", "opp", "player", "type", "avail", "result", "loc"];
  const state = { q: "", sort: DEFAULTS.sort };
  MULTI.forEach(k => (state[k] = new Set()));
  const params = new URLSearchParams(location.search);
  state.q = params.get("q") || ""; el.q.value = state.q;
  if (["asc", "desc"].includes(params.get("sort"))) state.sort = params.get("sort");
  MULTI.forEach(k => (params.get(k) || "").split(",").filter(Boolean).forEach(v => state[k].add(v)));

  // ---- custom dropdowns (built from the <select> markup, which is then removed) ----
  const OPT_ICONS = { youtube: "▶", highlights: "HL", nflplus: "+", W: "W", L: "L", NC: "NC", home: "⌂", away: "✈", neutral: "◎", regular: "▤", post: "★", superbowl: "🏆" };
  const CHECK = `<svg width="14" height="14" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const dropdowns = [];
  const mq = matchMedia("(max-width: 720px)");
  const sheetMode = () => mq.matches;
  let openDD = null;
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
      <button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="lbl-${key}">
        <span class="dd-val"></span><span class="dd-n"></span><span class="dd-x" aria-label="Reset ${esc(labelText)}" title="Reset">×</span>
        <svg class="dd-chev" width="12" height="8" viewBox="0 0 12 8"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
      </button>
      <div class="dd-panel" hidden>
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
      if (sheetMode()) {                                             // phone sheet: panel opens inline, CSS sizes it
        ul.style.maxHeight = ""; dd.classList.remove("up", "right");
        if (input) { input.value = ""; filter(""); }                 // no auto-focus: it would pop the keyboard
        const c0 = visible().findIndex(li => isSel(li.dataset.v)); highlight(c0 < 0 ? 0 : c0);
        requestAnimationFrame(() => panel.scrollIntoView({ block: "nearest", behavior: "smooth" }));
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
      if (refocus) btn.focus();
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
  document.addEventListener("pointerdown", e => { if (openDD && !e.target.closest(".dd.open")) openDD.close(); });
  const syncDropdowns = () => dropdowns.forEach(d => d.sync());
  document.querySelectorAll(".filters select").forEach(enhance);

  function matches(g, f) {
    const any = (set, test) => set.size === 0 || [...set].some(test);
    if (f.q && !f.q.toLowerCase().split(/\s+/).every(t => g.haystack.includes(t))) return false;
    return any(f.season, v => String(g.season) === v)
      && any(f.opp, v => g.fr === v)
      && any(f.player, v => g.players.includes(v))
      && any(f.type, v => v === "post" ? g.post : g.type === v)
      && any(f.avail, v => v === "highlights" ? !!g.hl && g.src !== "youtube" : g.src === v)
      && any(f.result, v => g.result === v)
      && any(f.loc, v => g.loc === v);
  }

  function renderStats(list) {
    const w = list.filter(g => g.result === "W").length, l = list.filter(g => g.result === "L").length;
    const t = list.filter(g => g.result === "T").length;
    const seasons = uniq(list.map(g => g.season)).sort((a, b) => a - b);
    const span = seasons.length ? (seasons.length > 1 ? `${seasons[0]}–${seasons[seasons.length - 1]}` : seasons[0]) : "—";
    const items = [
      [list.length, "Replays"],
      [list.filter(g => g.src === "youtube").length, "Free full games"],
      [list.filter(g => g.hl && g.src !== "youtube").length, "Free highlights"],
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
    if (g.src === "youtube") return { kind: "full", url: yt(g.id), label: "▶ Watch full game", src: "Free · NFL on YouTube" };
    if (g.hl) return { kind: "hl", url: yt(g.hl.id), label: "▶ Watch highlights", src: "Official highlights · NFL" };
    if (g.plus) return { kind: "plus", url: g.plus, label: "Watch on NFL+", src: "NFL+ Premium" };
    return { kind: "none", url: "", label: "", src: "No replay available" };
  }

  function thumb(g, p) {
    const vid = p.kind === "full" ? g.id : p.kind === "hl" ? g.hl.id : null;
    if (vid) return `
        <a class="thumb" href="${p.url}" target="_blank" rel="noopener" aria-label="${p.kind === "full" ? "Watch full game" : "Watch highlights"}: ${esc(g.title)}">
          <img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(vid)}/maxresdefault.jpg"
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
          <span class="mu-team">${away ? bills : opp}<b>${away ? g.bills : g.them}</b></span>
          <span class="mu-at">${g.loc === "neutral" ? "vs" : "@"}</span>
          <span class="mu-team">${away ? opp : bills}<b>${away ? g.them : g.bills}</b></span>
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

  // Up to two side-by-side buttons: the free video(s) first, then the NFL+ full game.
  function buttons(g) {
    const b = [];
    if (g.src === "youtube") b.push(`<a class="btn btn-free" href="${yt(g.id)}" target="_blank" rel="noopener"><svg class="btn-ico" width="11" height="12" viewBox="0 0 20 22" aria-hidden="true"><path d="M0 0l20 11L0 22z" fill="currentColor"/></svg><span class="lbl">Full game <small>free</small></span></a>`);
    if (g.hl) b.push(`<a class="btn btn-hl" href="${yt(g.hl.id)}" target="_blank" rel="noopener"><svg class="btn-ico" width="11" height="12" viewBox="0 0 20 22" aria-hidden="true"><path d="M0 0l20 11L0 22z" fill="currentColor"/></svg><span class="lbl">Highlights <small>${fmtSecs(g.hl.secs)}</small></span></a>`);
    if (g.src !== "youtube" && g.plus) b.push(`<a class="btn btn-plus" href="${g.plus}" target="_blank" rel="noopener"><span>Full game</span><span class="plus-tag">NFL+</span></a>`);
    return `<div class="btn-row">${b.join("")}</div>`;
  }

  function card(g, i) {
    const p = primary(g);
    const tagCls = g.type === "superbowl" ? "tag sb" : g.post ? "tag post" : "tag";
    const players = g.players.map(x => `<b>${esc(x)}</b>`).join(", ");
    return `
      <article class="card ${p.kind}" data-i="${i}" style="animation-delay:${Math.min(i % PAGE, 12) * 35}ms">
       <div class="card-inner">
        <div class="face front">
          ${thumb(g, p)}
          <button type="button" class="flip-btn" aria-label="Show game details">${FLIP}Details</button>
          <div class="body">
            <div class="tags"><span class="${tagCls}">${esc(g.label)}</span><span class="tag">${LOC[g.loc]}</span></div>
            <h3>${esc(g.title)}</h3>
            ${scoreRow(g)}
            <p class="meta">${fmtDate(g.date)} · ${g.season} season · ${g.loc === "away" ? "at" : "vs."} ${esc(g.opp)}</p>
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
            <div class="actions">${buttons(g)}</div>
          </div>
        </div>
       </div>
      </article>`;
  }

  // Flip: the Details/Back buttons, or a click on the card body that isn't a link.
  el.grid.addEventListener("click", e => {
    const c = e.target.closest(".card"); if (!c) return;
    const viaBtn = e.target.closest(".flip-btn");
    if (!viaBtn && (e.target.closest("a, button") || !e.target.closest(".face.front .body, .face.back"))) return;
    const flipped = c.classList.toggle("flipped");
    c.querySelector(".front").inert = flipped;
    c.querySelector(".back").inert = !flipped;
    if (viaBtn) c.querySelector(flipped ? ".back .flip-btn" : ".front .flip-btn").focus({ preventScroll: true });
  });

  let list = [];
  function render(keepPage) {
    const f = state;
    syncDropdowns();
    if (!keepPage) shown = PAGE;
    list = GAMES.filter(g => matches(g, f)).sort((a, b) => (f.sort === "asc" ? 1 : -1) * a.date.localeCompare(b.date));
    renderStats(list);
    const active = f.q || MULTI.some(k => f[k].size);
    const order = f.sort === "asc" ? "oldest" : "newest";
    el.count.textContent = active ? `Showing ${list.length} of ${GAMES.length} replays, ${order} first`
                                  : `Showing all ${GAMES.length} replays, ${order} first`;
    el.grid.innerHTML = list.length ? list.slice(0, shown).map(card).join("")
      : `<div class="empty">No replays match those filters. <br>Try clearing one or two.</div>`;
    el.more.hidden = list.length <= shown;
    el.more.textContent = `Show more (${list.length - shown} left)`;
    const nf = MULTI.reduce((n, k) => n + f[k].size, 0) + (f.sort !== DEFAULTS.sort ? 1 : 0);
    $("fab-n").textContent = nf || "";
    $("fab").setAttribute("aria-label", nf ? `Filters, ${nf} active` : "Filters");
    $("sheet-apply").textContent = list.length ? `Show ${list.length} replay${list.length === 1 ? "" : "s"}` : "No matches";
    const p = new URLSearchParams();
    if (f.q) p.set("q", f.q);
    MULTI.forEach(k => { if (f[k].size) p.set(k, [...f[k]].join(",")); });
    if (f.sort !== DEFAULTS.sort) p.set("sort", f.sort);
    history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
  }

  el.more.addEventListener("click", () => {
    const from = shown; shown += PAGE;
    el.grid.insertAdjacentHTML("beforeend", list.slice(from, shown).map(card).join(""));
    el.more.hidden = list.length <= shown;
    el.more.textContent = `Show more (${list.length - shown} left)`;
  });
  let t;
  el.q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { state.q = el.q.value.trim(); render(); }, 120); });
  $("clear").addEventListener("click", () => {
    MULTI.forEach(k => state[k].clear()); state.q = ""; el.q.value = ""; state.sort = DEFAULTS.sort; render();
  });
  $("sheet-clear").addEventListener("click", () => { MULTI.forEach(k => state[k].clear()); state.sort = DEFAULTS.sort; render(); });

  // ---- phone: floating Filters button opens the filters as a bottom sheet ----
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
  $("sheet-close").addEventListener("click", () => closeSheet());
  backdrop.addEventListener("click", () => closeSheet());
  $("sheet-apply").addEventListener("click", () => { closeSheet(); el.count.scrollIntoView({ behavior: "smooth", block: "start" }); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !e.defaultPrevented && sheet.classList.contains("open")) closeSheet(); });
  mq.addEventListener("change", () => closeSheet(false));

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
