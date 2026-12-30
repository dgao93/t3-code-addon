"use strict";

module.exports = (core) => {
  const { state, log, alive, zoomOf, call, savePanesSoon, schedulePrep, coverFor, roomForAnother, geometry, layout, syncDim } = core;
  const { visibleFocus } = core.later;

  const SLOT_HTML = "data:text/html;charset=utf-8," + encodeURIComponent(`<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:#191919;overflow:hidden}
div{position:absolute;inset:8px;border:1.5px dashed rgba(255,255,255,.14);border-radius:12px}
</style></head><body><div></div></body></html>`);
  const SLIDE_MS = 150;
  function paneSlot() {
    if (state.slot && alive(state.slot.webContents)) return state.slot;
    try { if (state.slot) { state.win.contentView.removeChildView(state.slot); state.slot.webContents?.close(); } } catch {}
    state.slot = null;
    try {
      const v = new core.E.WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, focusOnNavigation: false } });
      v.setBackgroundColor("#191919");
      v.setVisible(false);
      v.webContents.loadURL(SLOT_HTML).catch(() => {});
      v.webContents.on("focus", () => visibleFocus());
      state.win.contentView.addChildView(v, 0);
      state.slot = v;
      return v;
    } catch (e) { log(`pane drag: no gap view: ${e}`); return null; }
  }
  function pdApply(d, key, x) {
    const top = d.g.top, height = d.g.H - d.g.top;
    if (key === "slot") { try { if (d.slot) d.slot.setBounds({ x: Math.round(x), y: top, width: d.w, height }); } catch {} return; }
    const b = { x: Math.round(x), y: top, width: d.wOf.get(key), height };
    try { key.view.setBounds(b); } catch {}
    if (key.cover) coverFor(key, b, !state.hidden && !key.ready);
  }
  function pdTween(d, key, to) {
    const a = d.anim.get(key);
    if (a && a.to === to) return;
    const from = a ? a.now : to;
    d.anim.set(key, { from, to, t0: Date.now(), now: from });
    if (from !== to && !d.timer) d.timer = setInterval(() => pdTick(d), 16);
  }
  function pdTick(d) {
    if (state.paneDrag !== d) { clearInterval(d.timer); d.timer = null; return; }
    const now = Date.now();
    let busy = false;
    for (const [key, a] of d.anim) {
      if (a.now === a.to) continue;
      const t = Math.min(1, (now - a.t0) / SLIDE_MS);
      a.now = t >= 1 ? a.to : a.from + (a.to - a.from) * (1 - Math.pow(1 - t, 3));
      pdApply(d, key, a.now);
      if (a.now !== a.to) busy = true;
    }
    if (busy) return;
    clearInterval(d.timer);
    d.timer = null;
    if (d.phase === "settle") pdFinish(d);
  }
  function pdGapLeft(d, k) { let x = d.g.edges[0]; for (let j = 0; j < k; j++) x += d.wOf.get(d.others[j]); return x; }
  function pdLay(d) {
    let x = d.g.edges[0];
    d.others.forEach((q, j) => { if (j === d.at) x += d.w; pdTween(d, q, x); x += d.wOf.get(q); });
    pdTween(d, "slot", pdGapLeft(d, d.at));
  }
  function pdSame(d) {
    return state.panes.length === d.list.length + d.tail.length
      && state.panes.every((p, k) => p === (k < d.list.length ? d.list[k] : d.tail[k - d.list.length]));
  }
  function pdHolds(d) {
    if (!pdSame(d) || !state.win || state.win.isDestroyed()) return false;
    const g = geometry();
    return g.W === d.g.W && g.H === d.g.H && g.top === d.g.top && g.shown === d.g.shown && g.px.every((v, k) => v === d.g.px[k]);
  }
  function pdReset(d) { call(d.wc, "window.__t3split.paneDragReset && window.__t3split.paneDragReset()"); }
  function pdLower(d) {
    try { if (d.slot) d.slot.setVisible(false); } catch {}
    call(d.wc, `document.documentElement.classList.remove("t3s-plift")`);
    try { if (d.pane.cover && state.win && !state.win.isDestroyed()) state.win.contentView.addChildView(d.pane.cover); } catch {}
  }
  function focusBack(b, from) {
    if (!b || b === from || !state.panes.includes(b) || state.focused !== from) return;
    state.focused = b;
    schedulePrep();
    savePanesSoon();
    syncDim();
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    if (w.isFocused()) { visibleFocus(); return; }
    if (state.focusBackFn) { try { w.removeListener("focus", state.focusBackFn); } catch {} }
    const back = state.focusBackFn = () => { state.focusBackFn = null; setTimeout(() => {
      if (!state.panes.includes(b) || (state.focused !== b && state.focused !== from)) return;
      state.focused = b;
      syncDim();
      visibleFocus();
    }, 50); };
    w.once("focus", back);
  }
  function pdRefocus(d) { focusBack(d.before, d.pane); }
  function focusFromPress(pane, held) {
    const fm = state.focusMoved, pressAt = Date.now() - (Number.isFinite(held) ? held : 0) - 300;
    return fm && fm.to === pane && fm.at >= pressAt ? fm.from : null;
  }
  function pdStart(pane, msg) {
    const w = state.win, wc = pane.view.webContents;
    const refuse = (why) => { call(wc, "window.__t3split.paneDragReset && window.__t3split.paneDragReset()"); if (why) log(`pane drag: not started (${why})`); };
    if (!w || w.isDestroyed() || !Number.isFinite(msg.sx0) || !Number.isFinite(msg.sx)) return refuse("");
    if (state.paneDrag || state.drag) return refuse("another drag is under way");
    if (state.hidden || state.dialog) return refuse("Settings or a dialog is showing");
    const g = geometry(), i = state.panes.indexOf(pane);
    if (i < 0 || i >= g.shown || g.shown < 2) return refuse("pane not on screen");
    const list = state.panes.slice(0, g.shown);
    const d = { pane, wc, i, g, list, tail: state.panes.slice(g.shown), others: list.filter((q) => q !== pane), at: i, w: g.px[i],
      home: g.edges[i], left: g.edges[i], sx0: msg.sx0, wOf: new Map(), anim: new Map(), phase: "drag", timer: null, commit: false };
    list.forEach((q, k) => { d.wOf.set(q, g.px[k]); if (q !== pane) d.anim.set(q, { from: g.edges[k], to: g.edges[k], t0: 0, now: g.edges[k] }); });
    d.anim.set("slot", { from: d.home, to: d.home, t0: 0, now: d.home });
    d.before = focusFromPress(pane, msg.held) || state.focused;
    d.slot = paneSlot();
    state.paneDrag = d;
    try {
      if (d.slot) { pdApply(d, "slot", d.home); d.slot.setVisible(true); w.contentView.addChildView(d.slot, 0); }
      w.contentView.addChildView(pane.view);
    } catch (e) { log(`pane drag: could not lift: ${e}`); }
    call(wc, `document.documentElement.classList.add("t3s-plift")`);
    pdMove(d, msg.sx);
  }
  function pdMove(d, sx) {
    if (state.paneDrag !== d || d.phase !== "drag" || !Number.isFinite(sx)) return;
    const lo = d.g.edges[0], hi = d.g.edges[d.list.length] - d.w;
    d.left = Math.max(lo, Math.min(hi, d.home + (sx - d.sx0)));
    pdApply(d, d.pane, d.left);
    let best = d.at, dist = Math.abs(pdGapLeft(d, d.at) - d.left);
    for (let k = 0; k <= d.others.length; k++) { const v = Math.abs(pdGapLeft(d, k) - d.left); if (v < dist - 0.5) { dist = v; best = k; } }
    if (best !== d.at) { d.at = best; pdLay(d); }
  }
  function pdEnd(d, cancel, why) {
    if (state.paneDrag !== d || d.phase !== "drag") return;
    d.phase = "settle";
    if (cancel) d.at = d.i;
    d.commit = d.at !== d.i;
    pdReset(d);
    if (why) log(`pane drag: put back (${why})`);
    pdLay(d);
    d.anim.set(d.pane, { from: d.left, to: d.left, t0: 0, now: d.left });
    pdTween(d, d.pane, pdGapLeft(d, d.at));
    if (!d.timer) pdFinish(d);
  }
  function pdFinish(d) {
    if (state.paneDrag !== d) return;
    clearInterval(d.timer);
    d.timer = null;
    state.paneDrag = null;
    pdLower(d);
    if (d.commit && pdSame(d)) {
      const order = d.others.slice();
      order.splice(d.at, 0, d.pane);
      state.panes = order.concat(d.tail);
      log(`pane moved: place ${d.i + 1} -> ${d.at + 1} of ${d.list.length}`);
    }
    pdRefocus(d);
    layout();
  }
  function pdAbort(why) {
    const d = state.paneDrag;
    if (!d) return;
    clearInterval(d.timer);
    d.timer = null;
    state.paneDrag = null;
    pdLower(d);
    pdReset(d);
    pdRefocus(d);
    log(`pane drag: dropped (${why})`);
  }
  function paneDragMsg(pane, msg) {
    if (msg.p === "start") { pdStart(pane, msg); return; }
    if (msg.p === "press") { if (!state.paneDrag) focusBack(focusFromPress(pane, msg.held), pane); return; }
    const d = state.paneDrag;
    if (!d || d.pane !== pane) return;
    if (msg.p === "move") pdMove(d, msg.sx);
    else if (msg.p === "end" && msg.missed && !(state.win && !state.win.isDestroyed() && state.win.isFocused())) pdEnd(d, true, "T3 lost the keyboard");
    else if (msg.p === "end") { if (msg.missed) log("pane drag: the release was missed; dropped where it was"); pdMove(d, msg.sx); pdEnd(d, false); }
    else if (msg.p === "cancel") pdEnd(d, true, String(msg.why || "pointer lost").slice(0, 40));
    else if (msg.p === "blur" && !(state.win && !state.win.isDestroyed() && state.win.isFocused())) pdEnd(d, true, "T3 lost the keyboard");
  }

  function targetAt(x) {
    const g = geometry();
    if (x < g.edges[0]) return null;
    let s = g.edges.findIndex((e, i) => i > 0 && x < e) - 1;
    if (s < 0) s = g.px.length - 1;
    const x0 = g.edges[s], w = g.px[s];
    if (x - x0 < w / 2) return { op: "replace", s, x0, w, label: "Open here" };
    const bad = !roomForAnother();
    return { op: "split", s, x0: x0 + w / 2, w: w / 2, label: bad ? "No room for another pane" : "Split view", bad };
  }
  function surfaceWc(s) { return state.panes.length ? state.panes[s] && state.panes[s].view.webContents : state.win.webContents; }
  function showTarget(t) {
    const prev = state.drag && state.drag.target;
    if (prev && (!t || prev.s !== t.s)) call(surfaceWc(prev.s), "window.__t3split.hideTarget()");
    state.drag.target = t;
    if (!t) return;
    const g = geometry();
    const originX = state.panes.length ? g.edges[t.s] : 0;
    const wc = surfaceWc(t.s);
    const z = zoomOf(wc);
    call(wc, `window.__t3split.showTarget(${JSON.stringify({ x: (t.x0 - originX) / z, w: t.w / z, label: t.label, bad: !!t.bad })})`);
  }
  function resetAll() {
    call(state.win.webContents, "window.__t3split.arm(false), window.__t3split.reset()");
    for (const p of state.panes) call(p.view.webContents, "window.__t3split.arm(false), window.__t3split.reset()");
  }
  function railInput(type, x, y) {
    const wc = state.win && !state.win.isDestroyed() && state.win.webContents;
    if (!wc || wc.isDestroyed()) return;
    const ev = { type, x, y };
    if (type === "mouseMove") ev.modifiers = ["leftButtonDown"];
    else { ev.button = "left"; ev.clickCount = 1; }
    try { wc.sendInputEvent(ev); } catch (e) { log(`sidebar resize input failed: ${e}`); }
  }
  function railRelease() {
    const r = state.rail;
    state.rail = null;
    if (r && r.down) railInput("mouseUp", r.last != null ? r.last : r.hx, r.y);
  }
  function screenX(from, x) {
    if (from === "main" || !from) return x * zoomOf(state.win.webContents);
    if (!state.panes.includes(from)) return null;
    return from.view.getBounds().x + x * zoomOf(from.view.webContents);
  }

  return { paneSlot, pdHolds, pdEnd, pdAbort, paneDragMsg, targetAt, showTarget, resetAll, railInput, railRelease, screenX };
};
