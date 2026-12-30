"use strict";
const { isOn } = require("../settings.cjs");

module.exports = (core) => {
  const { state, MIN_PANE, alive, zoomOf, call, CAPTION, hashOf, syncFileMenuBounds, stillPlaces, viewerBounds, viewerFit,
    viewerOff, savePanesSoon, coverFor, focusedPane, paneHash } = core;
  const { paneSlot, pdHolds, pdAbort, railRelease, visibleFocus } = core.later;

  const REF_ZOOM = 1.0954;

  const STRIP = 40;
  function stripTop(z) { return Math.max(CAPTION, Math.round(STRIP * z)); }
  function minPane(z) { return Math.round(MIN_PANE * (z || REF_ZOOM) / REF_ZOOM); }
  const UBAR = 26;
  function geometry() {
    const w = state.win;
    const wc = w.webContents;
    const z = zoomOf(wc);
    const [W, fullH] = w.getContentSize();
    const H = fullH - (isOn("usageBar") ? Math.round(UBAR * z) : 0);
    const sb = Math.round(state.sidebarRight * z);
    const avail = W - sb;
    const min = minPane(z);
    const n = Math.max(1, Math.min(state.panes.length, Math.floor(avail / min)));
    if (!state.panes.length) return { W, H, z, sb, avail, px: [avail], edges: [sb, W], top: 0, shown: 0, min };
    const r = shareOut(state.panes.slice(0, n).map((p) => p.weight || 1), avail, min).map(Math.round);
    r[n - 1] += avail - r.reduce((a, b) => a + b, 0);
    const edges = [sb];
    for (const v of r) edges.push(edges[edges.length - 1] + v);
    return { W, H, z, sb, avail, px: r, edges, top: stripTop(z), shown: n, min };
  }
  function shareOut(weights, avail, min) {
    const px = weights.map(() => 0), open = new Set(weights.keys());
    for (let room = avail; ;) {
      const total = [...open].reduce((a, k) => a + weights[k], 0);
      const small = [...open].filter((k) => (room * weights[k]) / total < min);
      if (!small.length || small.length === open.size) {
        for (const k of open) px[k] = small.length ? room / open.size : (room * weights[k]) / total;
        return px;
      }
      for (const k of small) { px[k] = min; open.delete(k); room -= min; }
    }
  }
  function layout() {
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    if (state.rail && state.panes[0] !== state.rail.from) railRelease();
    savePanesSoon();
    call(w.webContents, `document.documentElement.classList.toggle("t3s-split", ${state.panes.length > 0}), document.documentElement.classList.toggle("t3s-panes-shown", ${state.panes.length > 0 && !state.hidden})`);
    showStrip();
    if (state.paneDrag && !pdHolds(state.paneDrag)) pdAbort("the panes changed");
    state.laidShown = 0;
    if (!state.panes.length) { viewerOff(); return; }
    if (state.paneDrag) {
      viewerOff();
      for (const p of state.paneDrag.list) if (p.ready && !state.hidden) { p.view.setVisible(true); if (p.cover) p.cover.setVisible(false); }
      return;
    }
    const g = geometry();
    state.laidShown = g.shown;
    if (g.shown > 1 && !state.slotSoon && !(state.slot && alive(state.slot.webContents)))
      state.slotSoon = setTimeout(() => { state.slotSoon = null; if (!core.disposed && state.win && !state.win.isDestroyed() && !state.paneDrag) paneSlot(); }, 300);
    const full = viewerFit(g);
    if (g.shown < state.panes.length && state.panes.indexOf(state.focused) >= g.shown && !(full && state.focused === full)) {
      const vis = state.panes.slice(0, g.shown);
      state.focused = vis.slice().reverse().find((p) => !p.newChatPending) || vis[vis.length - 1];
      if (w.isFocused()) visibleFocus();
    }
    state.panes.forEach((p, i) => {
      if (i >= g.shown && p !== full) {
        p.view.setVisible(false);
        coverFor(p, { x: 0, y: g.top, width: 1, height: 1 }, false);
        return;
      }
      const b = p === full ? viewerBounds(g) : { x: g.edges[i], y: g.top, width: g.px[i], height: g.H - g.top };
      p.view.setBounds(b);
      syncFileMenuBounds(p, b);
      p.view.setVisible((!state.hidden || !!state.still?.hide) && p.ready);
      coverFor(p, b, !state.hidden && !p.ready);
      call(p.view.webContents, `document.documentElement.classList.toggle("t3s-solo", ${state.panes.length === 1})`);
      call(p.view.webContents, `document.documentElement.classList.toggle("t3s-notlast", true)`);
      call(p.view.webContents, `document.documentElement.classList.toggle("t3s-sbbtn", ${i === 0 && state.sidebarRight < 8})`);
      call(p.view.webContents, `(document.documentElement.classList.remove("t3s-popout"), document.documentElement.classList.toggle("t3s-canpop", ${g.shown >= 2}))`);
    });
    if (full) { try { const kids = w.contentView.children; if (kids[kids.length - 1] !== full.view) w.contentView.addChildView(full.view); } catch {} }
    syncDim();
    if (state.hidden && state.still?.shown === g.shown) {
      const { panes, ...at } = stillPlaces();
      call(w.webContents, `window.__t3split.placeStills(${JSON.stringify(at)})`);
    }
  }

  function syncDim() {
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    const shown = state.panes.length && !state.hidden ? geometry().shown : 0;
    const f = focusedPane();
    const fh = state.panes.length && f ? (paneHash(f) || "") : "";
    const drafts = state.panes.filter(p => p.sectionDraft && alive(p.view.webContents) && p.sectionDraft.hash === hashOf(p.view.webContents)).map(p => p.sectionDraft);
    const closed = [];
    if (state.closedDrafts.size) {
      const visible = new Set([...state.panes,...state.popouts.filter(r=>!r.gone).map(r=>r.pane)]
        .filter(p=>p.ready && !p.newChatPending).map(p=>hashOf(p.view.webContents)));
      if (!state.panes.length && !state.keptWaiting) visible.add(hashOf(w.webContents));
      for (const [id,{hash,at,text}] of state.closedDrafts) {
        if (text) closed.push({id,at,text:text.trim().split(/\r?\n/,1)[0].slice(0,80)});
        else if (visible.has(hash)) state.closedDrafts.delete(id);
        else closed.push({id,hash,at});
      }
    }
    const focusKey = JSON.stringify([fh, drafts, closed]);
    if (focusKey !== state.focusHashSent && alive(w.webContents)) {
      state.focusHashSent = focusKey;
      w.webContents.executeJavaScript(`window.__t3FocusHash = ${JSON.stringify(fh)}; window.__t3SectionDrafts = ${JSON.stringify(drafts)}; window.__t3ClosedDrafts = ${JSON.stringify(closed)}; window.dispatchEvent(new CustomEvent("t3split-focus"))`).catch(() => { state.focusHashSent = null; });
    }
    state.panes.forEach((p, i) => setDim(p, shown >= 2 && i < shown && p !== f && p !== state.viewerFull));
    for (const r of state.popouts) setDim(r.pane, false);
    for (const p of state.spares) setDim(p, false);
  }
  function setDim(p, on) {
    if (p.dimmed === on || !alive(p.view.webContents)) return;
    p.dimmed = on;
    call(p.view.webContents, `document.getElementById("t3s-dimmer")?.classList.toggle("on", ${on})`);
  }
  function showStrip() {
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    const on = state.panes.length > 0 && !state.hidden;
    const z = zoomOf(w.webContents), h = (stripTop(z) / z).toFixed(2);
    call(w.webContents, `(document.documentElement.style.setProperty("--t3s-sbr", Math.max(0, window.__t3split.sidebarRight ? window.__t3split.sidebarRight() : ${state.sidebarRight || 0}) + "px"), document.documentElement.style.setProperty("--t3s-strip-h", "${h}px"), document.documentElement.classList.toggle("t3s-strip", ${on}))`);
  }
  function sidebarMoved(was) {
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    clearTimeout(state.sidebarSettle);
    state.sidebarSettle = setTimeout(queueLayout, 150);
    if (!state.panes.length || state.paneDrag || state.hidden || was < 8 || state.sidebarRight < 8 || state.panes.some((p) => !p.ready || p.viewer)) { layout(); return; }
    const g = geometry();
    if (g.shown !== state.panes.length || state.laidShown !== state.panes.length) { layout(); return; }
    state.panes.forEach((p, i) => {
      const bounds = { x: g.edges[i], y: g.top, width: g.px[i], height: g.H - g.top };
      p.view.setBounds(bounds);
      syncFileMenuBounds(p, bounds);
    });
  }
  function queueLayout() {
    if (state.layoutQueued) return;
    state.layoutQueued = true;
    setTimeout(() => { state.layoutQueued = false; layout(); }, 16);
  }
  function equalize() { for (const p of state.panes) p.weight = 1; }

  return { stripTop, geometry, shareOut, layout, syncDim, showStrip, sidebarMoved, queueLayout, equalize };
};
