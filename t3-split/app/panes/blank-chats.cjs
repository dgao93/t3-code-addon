"use strict";

module.exports = (core) => {
  const { state, log, alive, sleep, js, hashOf, isChatRoute } = core;
  const { focusedPane, paneHash } = core.later;

  const NEW_BTN = `main [aria-label^="New thread in "]`;
  state.projectByHash = {};
  state.threadByProject = {};
  state.draftByProject = {};
  state.navAt = {};
  function savedDraft(id, part = "draftThreadsByThreadKey") {
    try { return ((JSON.parse(localStorage.getItem("t3code:composer-drafts:v1") || "{}").state || {})[part] || {})[id] || null; } catch { return null; }
  }
  function pageProject(saved, button) {
    const m = /^#\/(draft|[0-9a-f-]{36})\/([^/?]+)/i.exec(location.hash), b = document.querySelector(button);
    if (!m) return null;
    const id = decodeURIComponent(m[2]), label = b ? b.getAttribute("aria-label") : null;
    const name = (env, project) => env && project ? `${String(env).toLowerCase()}:${project}` : null;
    let key = null;
    if (m[1] === "draft") { const d = saved(id); key = d && name(d.environmentId, d.projectId); }
    else {
      const at = b && Object.keys(b).find((k) => k.startsWith("__reactFiber"));
      for (let f = at ? b[at] : null, n = 0; f && !key && n < 60; f = f.return, n++) {
        const p = [f.memoizedProps, f.alternate && f.alternate.memoizedProps]
          .find((x) => x && x.activeProject && x.activeThreadId === id && String(x.activeThreadEnvironmentId).toLowerCase() === m[1].toLowerCase());
        if (p) key = name(p.activeProject.environmentId, p.activeProject.id);
      }
    }
    return key || label ? { key, label } : null;
  }
  const PAGE_PROJECT = `(${pageProject.toString()})(${savedDraft.toString()}, ${JSON.stringify(NEW_BTN)})`;
  function projectOf(wc, fresh) {
    const h = hashOf(wc);
    if (!fresh && state.projectByHash[h]) return Promise.resolve(state.projectByHash[h]);
    return js(wc, PAGE_PROJECT).then((r) => {
      if (r && r.key && hashOf(wc) === h) {
        state.projectByHash[h] = r;
        if (!/^#\/draft\//.test(h)) state.threadByProject[r.key] = h;
      }
      return r;
    });
  }
  async function settledProject(wc, hash, gone) {
    const until = Date.now() + 10000;
    while (Date.now() < until && !gone()) {
      if (hashOf(wc) === hash) {
        const r = await projectOf(wc, true);
        if (r && hashOf(wc) === hash && (r.key || Date.now() - (state.navAt[wc.id] || 0) > 1000)) return r;
      }
      await sleep(150);
    }
    return null;
  }
  const noProjectKey = (key) => !key || /[\\/]\.t3[\\/]scratch[\\/]?$/i.test(key);
  function draftRecord(wc, hash) {
    let id;
    try { id = decodeURIComponent(/^#\/draft\/([^/?]+)/.exec(hash)[1]); } catch { return Promise.resolve(null); }
    return js(wc, `((id) => { const saved = ${savedDraft.toString()}, d = saved(id), left = saved(id, "draftsByThreadKey"), api = window.__t3split;
    const box = document.querySelector('[data-chat-composer-form] [contenteditable="true"], [data-chat-composer-form] textarea');
    return { known: !!d, env: String(d?.environmentId || "").toLowerCase(), project: d?.projectId, logicalProjectKey: String(d?.logicalProjectKey || ""), group: d?.group ? d.group.id : null, sent: !!d?.promotedTo,
      box: location.hash === ${JSON.stringify(hash)} && api && api.archiveDraftStatus ? api.archiveDraftStatus(id, { startup: true }) : "loading",
      words: box ? /[^\\s\\u200B]/.test(box.value || box.textContent || "") : null,
      kept: !!left && (!!String(left.prompt || "").trim() || !!left.attachments?.length || !!left.files?.length) }; })(${JSON.stringify(id)})`);
  }
  const draftKind = (wc, hash) => draftRecord(wc, hash).then((r) => !r?.known ? "unknown"
    : noProjectKey(r.logicalProjectKey) ? "noProject" : "project");
  const openDrafts = () => [state.panes.length ? null : state.win.webContents, ...[...state.panes, ...state.popouts.filter((r) => !r.gone).map((r) => r.pane), ...state.spares.filter((p) => p.draftProject)].map((p) => p.view.webContents)]
    .filter((wc) => alive(wc) && /^#\/draft\//.test(hashOf(wc)));
  async function usedDrafts() {
    const used = new Set(), spare = (wc) => state.spares.some((p) => p.view.webContents === wc);
    const ask = async (wc) => {
      const h = hashOf(wc), r = await draftRecord(wc, h);
      if (r && (r.sent || r.box === "edited" || (r.kept && (r.box !== "blank" || spare(wc))))) used.add(h);
    };
    const at = openDrafts();
    if (at.length) await Promise.race([Promise.all(at.map(ask)), sleep(300)]);
    for (const p of state.spares) if (used.has(p.draftHash)) p.draftProject = null;
    return used;
  }
  async function draftAsked(wc, hash, want, still) {
    const named = !!want && !!(want.key || want.none);
    for (const end = Date.now() + 1500; still(); await sleep(100)) {
      const r = await draftRecord(wc, hash);
      if (!still()) break;
      if (r && (r.sent || r.box === "edited")) return "used";
      if (r && r.project && named && !want.none && `${r.env}:${r.project}` !== want.key) return "other";
      const right = named && !!r?.known && (want.group === undefined || r.group === want.group) &&
        (want.none ? (!want.env || r.env === want.env) && noProjectKey(r.logicalProjectKey) : `${r.env}:${r.project}` === want.key);
      if (r?.box === "blank" && !r.kept && (right || !named)) return right ? "asked" : "blank";
      if (Date.now() <= end) continue;
      if (!r) break;
      if (r.kept || (r.box === "loading" && r.words)) return "used";
      if (named && r.known && !right) return "other";
      return r.box === "blank" || r.words === false ? "blank" : null;
    }
    return null;
  }
  async function clickNewThread(p, gone, want, limit) {
    const wc = p.view.webContents;
    let hit = null;
    const code = `(() => { if (location.hash.startsWith("#/draft/") || /What should we build/.test(document.querySelector("main")?.textContent || "")) return null;
    const r = ${PAGE_PROJECT}, b = document.querySelector(${JSON.stringify(NEW_BTN)});
    if (!r || !b || ${want.key ? `r.key !== ${JSON.stringify(want.key)}` : `r.label !== ${JSON.stringify(want.label)}`}) return null;
    b.click(); return r; })()`;
    const until = Date.now() + (limit || 3000);
    while (!hit && Date.now() < until) {
      if (gone()) return null;
      hit = await js(wc, code);
      if (!hit) await sleep(50);
    }
    if (!hit) return null;
    p.askedNew = true;
    for (let i = 0; i < 120; i++) {
      if (gone()) return null;
      const h = hashOf(wc);
      if (/^#\/draft\//.test(h)) { if (hit.key) state.draftByProject[hit.key] = h; p.askedNew = false; return { ...hit, hash: h }; }
      await sleep(50);
    }
    return null;
  }
  function markDraftUse(owner, h, wc) {
    if (wc) state.navAt[wc.id] = Date.now();
    const prev = owner.lastHash;
    owner.lastHash = h;
    let dropped = false;
    for (const p of state.spares) if (p.draftProject && (p.draftHash === h || p.draftHash === prev)) { p.draftProject = null; dropped = true; }
    if (dropped) schedulePrep();
  }
  const openSomewhere = (h) => hashOf(state.win.webContents) === h || state.panes.some((q) => paneHash(q) === h) || state.popouts.some((r) => paneHash(r.pane) === h);
  function sourceWc() {
    return state.panes.length ? focusedPane().view.webContents : state.win.webContents;
  }
  function schedulePrep(delay = 400) {
    clearTimeout(state.prepTimer);
    state.prepTimer = setTimeout(() => prepDraftSpare().catch((e) => log(`blank chat spare: ${e}`)), delay);
  }
  async function prepDraftSpare() {
    if (state.prepping || !state.win || state.win.isDestroyed()) return;
    if (state.newNoProject) return;
    state.prepping = true;
    let p = null;
    try {
    const src = sourceWc();
    const h = hashOf(src);
    if (!isChatRoute(h)) return;
    const from = await projectOf(src, true);
    if (!from || !from.key || !state.win || state.win.isDestroyed()) return;
    if (/^#\/draft\//.test(h) && !state.threadByProject[from.key]) {
      for (const w of [state.win.webContents, ...state.panes.map((q) => q.view.webContents)]) {
        if (!/^#\/draft\//.test(hashOf(w)) && isChatRoute(hashOf(w)) && (await projectOf(w))?.key === from.key) { state.threadByProject[from.key] = hashOf(w); break; }
      }
    }
    const thread = /^#\/draft\//.test(h) ? state.threadByProject[from.key] : h;
    if (!thread) return;
    const live = (p) => alive(p.view.webContents) && state.spares.includes(p);
    if (state.spares.some((p) => live(p) && p.draftProject === from.key && hashOf(p.view.webContents) === p.draftHash)) return;
    const free = state.spares.filter((q) => live(q) && q.ready && !q.prepping && !q.askedNew), plain = free.filter((q) => !q.draftProject);
    p = free.find((q) => q.draftProject) || (plain.length > (state.panes.length ? 0 : 1) ? plain[0] : null);
    if (!p) return;
    p.prepping = true;
      p.draftProject = null;
      const wc = p.view.webContents;
      const gone = () => !live(p);
      if (hashOf(wc) !== thread) await js(wc, `location.hash = ${JSON.stringify(thread)}; 0`);
      const r = await clickNewThread(p, gone, from);
      if (r && !gone() && !openSomewhere(r.hash)) { p.draftProject = r.key; p.draftHash = r.hash; }
    } finally {
      if (p) p.prepping = false;
      state.prepping = false;
    }
  }

  return { projectOf, settledProject, draftKind, draftAsked, openDrafts, usedDrafts, clickNewThread, markDraftUse, openSomewhere, schedulePrep };
};
