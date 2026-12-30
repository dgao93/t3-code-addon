"use strict";
const t3db = require("../../t3db.cjs");

module.exports = (core) => {
  const { state, log, alive, zoomOf, call, toast, CAPTION, hashOf, isChatRoute, sameChat, syncFileMenuBounds, forkForget, mainCovers,
    setHidden, viewerReset } = core;
  const { savePanesSoon, savedIdentity, savedPaneRoute, watchSavedPane, threadLive, closePage, makePane, dropCover,
    warmSpares, takePane, retire, foldLast, paneShowing, holderOf, paneHash, focusWhenShown, focusPaneOf, goPage, recentSoon,
    roomForAnother, stripTop, geometry, layout, syncDim, pdAbort, visibleFocus, holdGuard } = core.later;

  const POP_MIN_W = 680;
  const POP_STRIP_HTML = "data:text/html;charset=utf-8," + encodeURIComponent(`<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:#191919;overflow:hidden;-webkit-app-region:no-drag;user-select:none;cursor:default}
#s{position:absolute;top:0;left:0;right:0;height:var(--h,40px);box-sizing:border-box;border-bottom:1px solid #2C2C2C;display:flex;align-items:center;padding:0 150px 0 16px;-webkit-app-region:drag}
#t{font:500 12px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:#9E9E9E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style></head><body><div id="s"><span id="t"></span></div><script>window.set=(t,h)=>{document.getElementById("t").textContent=t;document.documentElement.style.setProperty("--h",h+"px");};</script></body></html>`);
  const popoutShowing = (hash) => (isChatRoute(hash) && state.popouts.find((r) => !r.gone && sameChat(paneHash(r.pane), hash))) || null;
  const popTop = (rec) => stripTop(zoomOf(rec.pane.view.webContents));
  function popSaved(rec) {
    if (rec.gone && rec.quitSave) return rec.quitSave;
    if (rec.gone || rec.pane.view.webContents.isDestroyed()) return null;
    let bounds = rec.bounds || null;
    try { if (rec.win && !rec.win.isDestroyed()) bounds = rec.win.getNormalBounds(); } catch {}
    return { hash: savedPaneRoute(rec.pane), slot: rec.slot, frac: rec.frac, bounds };
  }
  function popFit(b) {
    try {
      const wa = core.E.screen.getDisplayMatching(b).workArea;
      const width = Math.min(Math.max(360, Math.round(b.width)), wa.width), height = Math.min(Math.max(300, Math.round(b.height)), wa.height);
      const x = Math.min(Math.max(wa.x, Math.round(b.x)), wa.x + wa.width - width), y = Math.min(Math.max(wa.y, Math.round(b.y)), wa.y + wa.height - height);
      return { x, y, width, height };
    } catch { return { x: Math.round(b.x) || 0, y: Math.round(b.y) || 0, width: Math.round(b.width) || 800, height: Math.round(b.height) || 850 }; }
  }
  function popWindow(bounds) {
    try {
      const pw = new core.E.BrowserWindow({
        ...bounds, minWidth: 360, minHeight: 300, show: false, backgroundColor: "#191919", title: "T3 Code", autoHideMenuBar: true,
        titleBarStyle: "hidden", titleBarOverlay: { color: "#191919", symbolColor: "#f8fafc", height: CAPTION },
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      try { pw.removeMenu(); } catch {}
      return pw;
    } catch (e) { log(`pop out: no window: ${e && e.stack || e}`); return null; }
  }
  function popBounds(rec) {
    const pw = rec.win;
    if (rec.gone || !pw || pw.isDestroyed()) return;
    const [cw, ch] = pw.getContentSize(), h = popTop(rec);
    const bounds = { x: 0, y: h, width: cw, height: Math.max(0, ch - h) };
    try { rec.pane.view.setBounds(bounds); syncFileMenuBounds(rec.pane, bounds, pw); } catch {}
    popStrip(rec);
  }
  function popStrip(rec) {
    const pw = rec.win;
    if (rec.gone || !pw || pw.isDestroyed()) return;
    const t = rec.title || "T3 Code", h = popTop(rec), sig = `${h}|${t}`;
    if (sig === rec.stripSig) return;
    pw.webContents.executeJavaScript(`window.set ? (window.set(${JSON.stringify(t)}, ${h}), true) : false`).then((ok) => { if (ok) rec.stripSig = sig; }).catch(() => {});
  }
  function popTitle(rec) {
    if (!rec || rec.gone || !rec.win || rec.win.isDestroyed()) return;
    const wc = rec.pane.view.webContents;
    if (!alive(wc)) return;
    wc.executeJavaScript(`(() => { const li = document.querySelector("header nav ol > li:last-child"); return ((li && li.textContent) || document.title || "").trim(); })()`).then((t) => {
      if (rec.gone || !rec.win || rec.win.isDestroyed()) return;
      t = String(t || "").replace(/\s+/g, " ").slice(0, 200) || "T3 Code";
      if (t !== rec.title) { rec.title = t; try { rec.win.setTitle(t); } catch {} }
      popStrip(rec);
    }).catch(() => {});
  }
  function popPageState(pane) {
    pane.dimmed = false;
    call(pane.view.webContents, `(document.documentElement.classList.add("t3s-popout", "t3s-notlast"), document.documentElement.classList.remove("t3s-canpop", "t3s-sbbtn", "t3s-plift", "t3s-pdrag"), document.getElementById("t3s-dimmer")?.classList.remove("on"))`);
  }
  function popAttach(rec, focus) {
    const { pane, win: pw } = rec;
    pw.contentView.addChildView(pane.view);
    popBounds(rec);
    const keepBounds = () => { try { if (!pw.isDestroyed()) rec.bounds = pw.getNormalBounds(); } catch {} };
    keepBounds();
    pw.on("resize", () => { keepBounds(); popBounds(rec); savePanesSoon(); });
    pw.on("moved", () => { keepBounds(); savePanesSoon(); });
    pw.on("page-title-updated", (e) => e.preventDefault());
    pw.on("focus", () => { if (!rec.gone && pane.popout === rec && alive(pane.view.webContents)) pane.view.webContents.focus(); });
    pw.on("focus", recentSoon);
    pw.on("closed", () => popClosed(rec));
    pw.on("minimize", () => holdGuard());
    const swc = pw.webContents;
    swc.setWindowOpenHandler(() => ({ action: "deny" }));
    swc.on("will-navigate", (e) => e.preventDefault());
    swc.on("focus", () => { if (!rec.gone && pane.popout === rec && alive(pane.view.webContents)) pane.view.webContents.focus(); });
    swc.on("did-finish-load", () => { rec.stripSig = null; popStrip(rec); });
    swc.loadURL(POP_STRIP_HTML).catch(() => {});
    rec.timer = setInterval(() => popTitle(rec), 2000);
    popPageState(pane);
    try { pane.view.setVisible(!!pane.ready); } catch {}
    if (focus) { pw.show(); try { pane.view.webContents.focus(); } catch {} } else pw.showInactive();
    popTitle(rec);
  }
  function popOut(pane) {
    const w = state.win;
    if (!w || w.isDestroyed() || pane.popout || !state.panes.includes(pane)) return;
    if (state.hidden) { log("pop out: skipped, Settings or a dialog is showing"); return; }
    if (state.panes.length < 2) { log("pop out: skipped, not split"); return; }
    if (pane.newChatPending || !pane.ready) { log("pop out: skipped, the chat is still opening"); return; }
    if (state.panes.filter((p) => !p.newChatPending).length < 2) { log("pop out: skipped, the chat beside it is still opening"); toast("Wait until the new chat is open"); return; }
    if (state.paneDrag) pdAbort("a pane popped out");
    const g = geometry(), i = state.panes.indexOf(pane);
    const frac = i < g.shown ? g.px[i] / g.avail : 1 / Math.max(2, Math.min(state.panes.length, g.shown));
    let b = { x: 0, y: 0, width: 800, height: 850 };
    try {
      const cb = w.getContentBounds(), vb = pane.view.getBounds(), wb = w.getBounds();
      b = { x: cb.x + vb.x, y: wb.y, width: Math.max(vb.width, POP_MIN_W), height: wb.height };
    } catch {}
    const pw = popWindow(popFit(b));
    if (!pw) return;
    const was = state.focused;
    state.panes.splice(i, 1);
    dropCover(pane);
    try { w.contentView.removeChildView(pane.view); } catch {}
    const rec = { pane, slot: i, frac, win: pw, title: null, stripSig: null, timer: null, gone: false, docking: false };
    pane.popout = rec;
    pane.focusFrom = undefined;
    forkForget(pane.view.webContents);
    state.popouts.push(rec);
    if (foldLast()) warmSpares();
    else if (was === pane || !state.panes.includes(state.focused)) state.focused = state.panes[Math.max(0, i - 1)];
    layout();
    popAttach(rec, true);
    syncDim();
    savePanesSoon();
    log(`pane ${i} popped out: ${paneHash(pane)} (${state.panes.length} panes left, ${state.popouts.length} popped out)`);
  }
  function popClosed(rec) {
    if (rec.gone) return;
    holdGuard();
    if (globalThis.__t3splitQuitting && !rec.docking) {
      try { rec.quitSave = popSaved(rec); } catch {}
      rec.gone = true;
      clearInterval(rec.timer);
      if (rec.pane.stopLoad) rec.pane.stopLoad();
      try { closePage(rec.pane.view.webContents); } catch {}
      return;
    }
    rec.gone = true;
    clearInterval(rec.timer);
    if (!rec.docking && rec.pane.stopLoad) rec.pane.stopLoad();
    const i = state.popouts.indexOf(rec);
    if (i >= 0) state.popouts.splice(i, 1);
    if (rec.docking) return;
    const p = rec.pane;
    p.popout = null;
    try { if (rec.win && !rec.win.isDestroyed()) rec.win.contentView.removeChildView(p.view); } catch {}
    forkForget(p.view.webContents);
    closePage(p.view.webContents);
    savePanesSoon();
    log("popped-out chat window closed");
  }
  function closePopout(rec) {
    if (rec.win && !rec.win.isDestroyed()) { try { rec.win.destroy(); } catch {} }
    popClosed(rec);
  }
  function closeAllPopouts() { for (const r of state.popouts.slice()) closePopout(r); }
  function focusPopout(rec) {
    const pw = rec.win;
    if (rec.gone || !pw || pw.isDestroyed()) return;
    holdGuard(rec);
    try { if (pw.isMinimized()) pw.restore(); pw.show(); pw.focus(); } catch {}
    try { rec.pane.view.webContents.focus(); } catch {}
  }
  function popNotice(rec, text) { call(rec.pane.view.webContents, `window.__t3split.toast && window.__t3split.toast(${JSON.stringify(text)})`); }
  function takePopoutView(rec) {
    const p = rec.pane, w = state.win;
    rec.docking = true;
    const i = state.popouts.indexOf(rec);
    if (i >= 0) state.popouts.splice(i, 1);
    try { rec.win.contentView.removeChildView(p.view); } catch {}
    p.popout = null;
    p.dimmed = undefined;
    viewerReset(p);
    call(p.view.webContents, `document.documentElement.classList.remove("t3s-popout")`);
    w.contentView.addChildView(p.view);
    try { p.view.webContents.setZoomFactor(zoomOf(w.webContents)); } catch {}
    return p;
  }
  function dockPane(rec) {
    const w = state.win, p = rec.pane;
    if (rec.gone || rec.docking || !rec.win || rec.win.isDestroyed()) return;
    if (!w || w.isDestroyed()) { popNotice(rec, "The main T3 window is not open"); return; }
    if (!alive(p.view.webContents)) { closePopout(rec); return; }
    const hash = paneHash(p), mainHash = hashOf(w.webContents);
    const raiseMain = () => { try { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } catch {} };
    const twin = paneShowing(hash);
    if (twin || (!state.panes.length && mainHash === hash)) {
      closePopout(rec);
      raiseMain();
      if (twin) focusPaneOf(twin); else visibleFocus();
      log(`dock: ${hash} already open in the main window; its pop-out closed`);
      return;
    }
    const unsplitOther = !state.panes.length && !isChatRoute(mainHash);
    if (!unsplitOther && !roomForAnother()) { popNotice(rec, "No room for another pane: widen the main window or close a pane"); log("dock: skipped, no room for another pane"); return; }
    if (state.paneDrag) pdAbort("a chat docked");
    takePopoutView(rec);
    if (unsplitOther) {
      goPage(w.webContents, hash);
      retire(p);
      try { rec.win.destroy(); } catch {}
      popClosed(rec);
      raiseMain();
      visibleFocus();
      savePanesSoon();
      log(`dock: ${hash} back on T3's own page`);
      return;
    }
    if (!state.panes.length) {
      const first = takePane(mainHash);
      first.weight = 1;
      state.panes.push(first);
    }
    const at = Math.max(0, Math.min(Number.isInteger(rec.slot) ? rec.slot : state.panes.length, state.panes.length));
    const others = state.panes.reduce((a, q) => a + (q.weight || 1), 0);
    const f = Math.min(0.7, Math.max(0.1, Number.isFinite(rec.frac) ? rec.frac : 1 / (state.panes.length + 1)));
    p.weight = (others * f) / (1 - f);
    state.panes.splice(at, 0, p);
    state.focused = p;
    if (state.hidden) setHidden(mainCovers());
    layout();
    try { rec.win.destroy(); } catch {}
    popClosed(rec);
    raiseMain();
    focusWhenShown(p);
    warmSpares(300);
    savePanesSoon();
    log(`docked ${hash} at pane ${at} (${state.panes.length} panes, ${state.popouts.length} popped out)`);
  }
  function reopenPopouts() {
    const list = state.pendingPopouts;
    const w = state.win;
    if (!list || !list.length || !w || w.isDestroyed()) return;
    state.pendingPopouts = null;
    const local = t3db.localEnv();
    const deferred = [];
    for (const s of list) {
      if (!s || typeof s.hash !== "string" || !isChatRoute(s.hash) || (s.hash.startsWith("#/draft/") && !s.live)) continue;
      if (holderOf(s.hash)) continue;
      if (!s.live) {
        const ref = savedIdentity(s.hash);
        if (!ref) continue;
        const verified = !local ? null : local === ref.env ? threadLive(ref.id) : true;
        if (verified == null) { deferred.push(s); continue; }
        if (!verified) continue;
      }
      const b = s.bounds && [s.bounds.x, s.bounds.y, s.bounds.width, s.bounds.height].every(Number.isFinite) ? s.bounds : null;
      let wb = { x: 80, y: 80, width: 800, height: 850 };
      try { wb = w.getBounds(); } catch {}
      const pw = popWindow(popFit(b || { x: wb.x + 40, y: wb.y + 40, width: POP_MIN_W, height: wb.height }));
      if (!pw) { deferred.push(s); continue; }
      let rec = null;
      try {
        const pane = makePane(s.hash);
        rec = { pane, slot: Number.isInteger(s.slot) ? s.slot : null, frac: Number.isFinite(s.frac) ? s.frac : null, win: pw, title: null, stripSig: null, timer: null, gone: false, docking: false, bounds: b };
        pane.popout = rec;
        state.popouts.push(rec);
        if (!s.live) watchSavedPane(pane, s.hash);
        try { w.contentView.removeChildView(pane.view); } catch {}
        popAttach(rec, false);
      } catch (e) {
        log(`restore: a pop-out did not open: ${e && e.stack || e}`);
        if (rec) closePopout(rec); else { try { pw.destroy(); } catch {} }
        deferred.push(s);
      }
    }
    if (deferred.length) {
      state.pendingPopouts = deferred;
      if (!state.popoutVerifyUntil) state.popoutVerifyUntil = Date.now()+20000;
      if (Date.now()<state.popoutVerifyUntil) setTimeout(() => {
        if (!core.disposed && state.win === w && state.pendingPopouts === deferred) reopenPopouts();
      },1000);
      else log("restore: saved the pop-outs not opened for the next start");
    }
    log(`reopened ${state.popouts.length} popped-out chat windows`);
    savePanesSoon();
  }

  return { popoutShowing, popSaved, popBounds, popTitle, popPageState, popOut, closePopout, closeAllPopouts, focusPopout,
    popNotice, dockPane, reopenPopouts };
};
