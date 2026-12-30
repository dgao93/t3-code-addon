
"use strict";

{
  const loaded = Object.keys(require.cache), { owns, LOADER } = require("./app/paths.cjs");
  for (const file of loaded) if (owns(file) && file !== LOADER && file !== module.filename) delete require.cache[file];
}
const paths = require("./app/paths.cjs");
const page = require("./app/pagebundle.cjs");
const t3db = require("./t3db.cjs");
const composer = require("./composer.cjs");
const scheduled = require("./scheduled.cjs");
const guard = require("./remove-guard.cjs");
const forkTree = require("./forktree.cjs");

const GEN = (globalThis.__t3splitGen = (globalThis.__t3splitGen || 0) + 1);
const state = { win: null, panes: [], focused: null, hidden: false, dialog: false, sidebarRight: 0, offs: [], drag: null, layoutQueued: false, popouts: [] };

const core = require("./app/panes/core.cjs")(state, GEN);
const { log, on, alive, zoomOf, call } = core;
const { isOurUrl, hashOf, routeFor, isFullPage, recentRoute } = core.add(require("./app/panes/routes.cjs"));
const { until, changeFolder, installMainMenu, syncFileMenuBounds, renameGroup, doRenameGroup } = core.add(require("./app/panes/menus.cjs"));
const { forkArm, forkBusy, forkKeyChar, forkForget, forkLineage, forkNav, chatRuns, forkBlocked, FORK_PAGE, forkPageNote,
  forkIn, forkFocused, forkThread, forkCtxNote, forkLabel, patchForkMenu } = core.add(require("./app/panes/forks.cjs"));
const { mainCovers, stillsOn, setHidden } = core.add(require("./app/panes/stills.cjs"));
const { mainViewerGone } = core.add(require("./app/panes/viewer.cjs"));
const { popSaved, popBounds, popOut, closePopout, closeAllPopouts, dockPane, reopenPopouts } = core.add(require("./app/panes/popouts.cjs"));
const { singleChatToSave, layoutRecord, writePanes, savePanesSoon, flushPanes, readSavedPanes, readSavedPopouts, restorePanes,
  mergeSaved, restoreFromDisk } = core.add(require("./app/panes/restore.cjs"));
const { holdKind, holdStart, popoutOf, drawnPage, holdEnd, inSideBox, readCards, saveCardsNow, askNow } = core.add(require("./app/panes/held-typing.cjs"));
const { projectOf, draftKind, draftAsked, markDraftUse, schedulePrep } = core.add(require("./app/panes/blank-chats.cjs"));
const { watchdog, newChatBeside, readNewChatKey, startNoProject, newNoProjectFromSidebar, newBesideFromSidebar,
  newInGroupBeside } = core.add(require("./app/panes/new-chat.cjs"));
const { closePage, makePane, removePane } = core.add(require("./app/panes/pane.cjs"));
const { warmSpares, takePane, retire } = core.add(require("./app/panes/spares.cjs"));
const { closePane, userClosePane, reopenSavedDraft, closeAll } = core.add(require("./app/panes/closing.cjs"));
const { paneHash, focusWhenShown, splitAfter, goPane, navigate, openFamily, openBeside, recentPush, recentNow, recentSoon,
  toggleRecent } = core.add(require("./app/panes/opening.cjs"));
const { geometry, shareOut, layout, syncDim, queueLayout } = core.add(require("./app/panes/layout.cjs"));
const { pdEnd, paneDragMsg, targetAt, railRelease } = core.add(require("./app/panes/drag.cjs"));
const { onMainRoute, noteMainChat, mainDuplicate } = core.add(require("./app/panes/main-page.cjs"));
const { onKey, visibleFocus } = core.add(require("./app/panes/keys.cjs"));
const { onConsole } = core.add(require("./app/panes/messages.cjs"));
const { refreshComposer, refreshAllComposers, notesSend, refreshScheduled } = core.add(require("./app/panes/updates.cjs"));
const { CSS, PANE_CSS } = core.add(require("./app/panes/css.cjs"));
const { leaving, onWindowClose, partAnswered, noteStarted } = core.add(require("./app/panes/quitting.cjs"));

state.closedDrafts = new Map(Array.isArray(globalThis.__t3splitClosedDrafts) ? globalThis.__t3splitClosedDrafts : []);
let focusedNow = null;
Object.defineProperty(state, "focused", { enumerable: true, configurable: true, get: () => focusedNow, set: (pane) => { if (pane !== focusedNow) { focusedNow = pane; recentSoon(); } } });

async function inject(wc, role) {
  if (!alive(wc)) return;
  try {
    const cssKey = await wc.insertCSS(CSS + (role === "pane" ? PANE_CSS : "") + composer.css + scheduled.css + guard.css + forkTree.css);
    if (core.disposed || globalThis.__t3splitGen !== GEN) { if (alive(wc)) wc.removeInsertedCSS(cssKey).catch(() => {}); return; }
    if (role === "main") { const old = state.mainCss; state.mainCss = { wc, key: cssKey }; if (old && old.wc === wc && alive(wc)) wc.removeInsertedCSS(old.key).catch(() => {}); }
    const res = await wc.executeJavaScript(page.start(role, GEN));
    if (core.disposed) return;
    const guardBad = typeof res === "string" && res.startsWith("guard-failed");
    if (guardBad) log(`PROBLEM: the remove-project chat count is not on the ${role === "main" ? "main page" : "pane"}: ${res.slice(14)}`);
    if (role === "main" && (res === "ok" || res === "again" || guardBad)) noteStarted(wc, guardBad ? res.slice(14) : true);
    refreshComposer(wc, composer.readLimits());
    if (role === "pane") {
      const pane = state.panes.find(p => p.view.webContents === wc);
      if (pane) syncFileMenuBounds(pane, pane.view.getBounds());
      else {
        const pop = state.popouts.find(r => !r.gone && r.pane.view.webContents === wc);
        if (pop) syncFileMenuBounds(pop.pane, pop.pane.view.getBounds(), pop.win);
      }
    }
    if (role === "main") { state.schedSig = null; refreshScheduled(); forkTree.push(wc); }
    if (role === "main" && state.panes.length) layout();
    if (role === "main" && state.viewerFull) call(wc, `document.documentElement.classList.add("t3s-viewer-over")`);
    if (role === "main" && state.dialog) { state.dialog = false; setHidden(mainCovers()); }
  } catch (e) { log(`inject ${role} failed: ${e}`); }
}

function attach(w) {
  if (state.win === w) return;
  state.win = w;
  globalThis.__t3splitQuitting = false;
  registerPanePreload();
  const wc = w.webContents;
  installMainMenu(wc);
  state.mainFullPage = isFullPage(hashOf(wc));
  state.lastHash = hashOf(wc);
  on(wc, "dom-ready", () => {
    if (state.drag) { state.drag = null; for (const p of state.panes) call(p.view.webContents, "window.__t3split.arm(false), window.__t3split.reset()"); }
    mainViewerGone("reloaded");
    state.focusHashSent = null;
    inject(wc, "main");
  });
  on(wc, "render-process-gone", () => mainViewerGone("crashed"));
  on(wc, "console-message", (...a) => onConsole("main", ...a));
  on(wc, "before-input-event", (event, input) => onKey(event, input, null));
  on(wc, "did-navigate-in-page", () => {
    try { forkNav("main", wc); } catch (e) { log(`fork: ${e && e.stack || e}`); }
    const previous = state.lastHash;
    if (mainDuplicate(wc)) { state.lastHash = hashOf(wc); return; }
    markDraftUse(state, hashOf(wc), wc);
    const covered = state.hidden;
    if (!state.panes.length || !state.forkFlight.has(wc.id)) onMainRoute(previous);
    if (covered && !state.hidden && state.panes.length && w.isFocused() && !inSideBox()) visibleFocus();
    savePanesSoon();
    if (!state.panes.length) schedulePrep();
  });
  on(wc, "did-navigate-in-page", recentSoon);
  on(wc, "did-navigate-in-page", () => refreshComposer(wc));
  on(w, "focus", recentSoon);
  recentSoon();
  on(w, "resize", queueLayout);
  on(w, "blur", () => setTimeout(() => { if (!core.disposed && state.paneDrag && !w.isDestroyed() && !w.isFocused()) pdEnd(state.paneDrag, true, "T3 lost the keyboard"); }, 100));
  on(w, "blur", railRelease);
  on(w, "close", (event) => onWindowClose(event, w));
  on(w, "query-session-end", () => { saveCardsNow(); flushPanes(); });
  on(w, "session-end", () => leaving("Windows is shutting down"));
  on(w, "closed", () => {
    leaving("T3's window closed");
    closeAllPopouts();
    for (const p of state.panes.concat(state.spares)) {
      if (p.stopLoad) p.stopLoad();
      closePage(p.view.webContents);
      try { p.cover && p.cover.webContents.close(); } catch {}
    }
    if (state.paneDrag) { clearInterval(state.paneDrag.timer); state.paneDrag = null; }
    try { state.slot && state.slot.webContents.close(); } catch {}
    state.slot = null;
    state.panes = []; state.spares = []; state.win = null;
  });
  inject(wc, "main");
  if (!state.panes.length) noteMainChat(hashOf(wc));
  warmSpares(4000);
  try { wc.setBackgroundThrottling(false); } catch {}
  const syncSidebar = () => wc.executeJavaScript(`window.__t3split ? window.__t3split.sidebarRight() : -1`)
    .then((r) => { if (state.win === w && r >= 0 && r !== state.sidebarRight) { state.sidebarRight = r; queueLayout(); } }).catch(() => {});
  setTimeout(syncSidebar, 600);
  setTimeout(syncSidebar, 2000);
  if (state.pendingRestore) {
    const t0 = Date.now();
    const poll = setInterval(() => {
      if (!state.pendingRestore || state.win !== w || w.isDestroyed()) { clearInterval(poll); return; }
      let ready = false;
      try { ready = !wc.isLoading() && /^t3code:/.test(wc.getURL()); } catch {}
      if (ready || Date.now() - t0 > 20000) { clearInterval(poll); log(`restore: page ${ready ? "ready" : "not ready after 20 s"} after ${Date.now() - t0} ms`); setTimeout(restoreFromDisk, 300); }
    }, 500);
    state.offs.push(() => clearInterval(poll));
  }
  if (state.pendingPopouts) { const t = setTimeout(reopenPopouts, 3000); state.offs.push(() => clearTimeout(t)); }
  log(`attached to window ${w.id}${state.pendingRestore ? `, ${state.pendingRestore.hashes.length} chats to reopen` : ""}`);
}
function consider(w) {
  if (state.win || w.isDestroyed() || w.__t3splitNotMain) return;
  let url = "";
  try { url = w.webContents.getURL(); } catch {}
  if (isOurUrl(url)) attach(w);
  else on(w.webContents, "did-finish-load", () => consider(w));
}

function onUncaught(e) {
  const stack = String((e && e.stack) || e);
  if (paths.owns(stack)) { log(`mod error (no box shown): ${stack}`); return; }
  log(`T3 error: ${stack}`);
  if (state.othersHandleErrors) return;
  try { core.E.dialog.showErrorBox("A JavaScript error occurred in the main process", stack); } catch {}
}
exports.start = (c) => {
  core.E = c.electron;
  state.othersHandleErrors = process.listenerCount("uncaughtException") > 1;
  process.on("uncaughtException", onUncaught);
  state.offs.push(() => process.removeListener("uncaughtException", onUncaught));
  const names = ["__t3splitKept", "__t3splitKeptLayout", "__t3splitKeptExtra"], before = names.map((n) => globalThis[n]);
  try { startInner(c); } catch (e) {
    const had = state.panes.length;
    try { exports.dispose(); } catch {}
    if (!had) names.forEach((n, i) => { globalThis[n] = before[i]; });
    throw e;
  }
};
function registerPanePreload() {
  if (globalThis.__t3splitPreload || !state.win) return;
  try {
    globalThis.__t3splitPreload = state.win.webContents.session.registerPreloadScript({
      type: "frame", id: "t3split-pane", filePath: paths.PANE_PRELOAD,
    }) || "t3split-pane";
  } catch (e) { log(`pane preload not registered: ${e}`); }
}
function startInner(c) {
  core.ctx = c;
  core.E = c.electron;
  on(core.E.app, "browser-window-created", (_e, w) => consider(w));
  on(core.E.app, "before-quit", () => leaving("T3 is quitting"));
  const wins = core.E.BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed())
    .sort((a, b) => (Number(b.isVisible()) - Number(a.isVisible())) || (a.id - b.id));
  for (const w of wins) consider(w);
  registerPanePreload();
  readCards();
  state.ctxTimer = setInterval(refreshAllComposers, 1000);
  clearInterval(state.watchdog);
  state.watchdog = setInterval(() => { try { watchdog(); } catch (e) { log(`watchdog failed: ${e}`); } }, 10000);
  state.offs.push(() => clearInterval(state.watchdog));
  state.offs.push(() => clearInterval(state.ctxTimer));
  state.schedTimer = setInterval(refreshScheduled, 5000);
  state.offs.push(() => { clearInterval(state.schedTimer); clearTimeout(state.sidebarSettle); clearTimeout(state.startedTimer); clearTimeout(state.answerTimer); scheduled.close(); composer.close(); t3db.dispose(); });
  composer.setLog(log);
  try { guard.start({ log, state }); } catch (e) { log(`remove guard start failed: ${e && e.stack || e}`); }
  state.offs.push(() => { try { guard.stop(); } catch {} });
  state.zoomSeen = null;
  state.zoomTimer = setInterval(() => {
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    syncDim();
    const views = [w.webContents, ...state.panes.filter((p) => p.ready).map((p) => p.view.webContents)].filter(alive);
    if (state.zoomSeen == null) { state.zoomSeen = zoomOf(w.webContents); return; }
    const moved = views.find((wc) => Math.abs(zoomOf(wc) - state.zoomSeen) > 1e-6);
    if (!moved) return;
    const z = zoomOf(moved);
    state.zoomSeen = z;
    for (const wc of [...views, ...state.panes.filter((p) => !p.ready).map((p) => p.view.webContents), ...state.spares.map((p) => p.view.webContents), ...state.popouts.map((r) => r.pane.view.webContents)].filter(alive)) { try { if (Math.abs(zoomOf(wc) - z) > 1e-6) wc.setZoomFactor(z); } catch {} }
    for (const r of state.popouts) popBounds(r);
    log(`zoom ${z.toFixed(3)}: panes re-split`);
    queueLayout();
  }, 250);
  state.offs.push(() => clearInterval(state.zoomTimer));
  state.newNoProject = readNewChatKey();
  log(`Ctrl+N beside: ${state.newNoProject ? "chat without a project (keybindings.json)" : "chat in the current project"}`);
  try { forkTree.start({ log, E: core.E, state, answered: (how) => partAnswered("sidebar", how) }); } catch (e) { log(`PROBLEM: fork lines start failed: ${e && e.stack || e}`); partAnswered("sidebar", e && e.message || e); }
  state.offs.push(() => { try { forkTree.stop(); } catch {} });
  try { patchForkMenu(); } catch (e) { log(`fork menu not added: ${e && e.stack || e}`); }
  const kept = globalThis.__t3splitKept, keptLayout = globalThis.__t3splitKeptLayout || {}, keptLater = globalThis.__t3splitKeptExtra || [];
  globalThis.__t3splitKept = globalThis.__t3splitKeptLayout = globalThis.__t3splitKeptExtra = null;
  const carried = globalThis.__t3splitPendingRestore;
  globalThis.__t3splitPendingRestore = null;
  const cold = !globalThis.__t3splitColdDone;
  if (cold) {
    globalThis.__t3splitColdDone = true;
    if (!(kept && kept.length)) state.pendingRestore = readSavedPanes();
    log(`start: ${state.pendingRestore ? state.pendingRestore.hashes.length + " chats saved to reopen" : "no saved chats to reopen"}`);
  } else if (carried) state.pendingRestore = carried;
  if (carried?.unverified) carried.checking = false;
  if (!cold && globalThis.__t3splitKeepUnverified) state.keepUnverifiedLayout = true;
  globalThis.__t3splitKeepUnverified = false;
  const keptPop = globalThis.__t3splitKeptPopouts;
  globalThis.__t3splitKeptPopouts = null;
  if (keptPop && keptPop.length) state.pendingPopouts = keptPop;
  else if (cold) state.pendingPopouts = readSavedPopouts();
  state.outgoing = (globalThis.__t3splitClosing || []).map((x) => (x && x.wc ? x : { wc: x, until: Date.now() + 1600 }))
    .filter((x) => x.wc && !x.wc.isDestroyed());
  globalThis.__t3splitClosing = [];
  const waiters = [];
  let waitTimer = null;
  state.offs.push(() => { clearTimeout(waitTimer); waitTimer = null; });
  const tickWait = () => {
    waitTimer = null;
    if (core.disposed) return;
    const open = state.outgoing.filter((x) => !x.wc.isDestroyed());
    if (open.some((x) => Date.now() < x.until)) { waitTimer = setTimeout(tickWait, 50); return; }
    if (open.length) log(`reload: ${open.length} closing pages still open past their 1.6 s; going on`);
    state.outgoing = [];
    for (const fn of waiters.splice(0)) { try { fn(); } catch (e) { log(`after reload: ${e && e.stack || e}`); } }
  };
  const afterUnload = (fn) => { waiters.push(fn); if (!waitTimer) tickWait(); };
  if (state.pendingPopouts && state.win) afterUnload(() => { const t = setTimeout(reopenPopouts, 800); state.offs.push(() => clearTimeout(t)); });
  if (kept && kept.length && state.win) {
    state.keptWaiting = { hashes: kept, later: keptLater, focused: Number.isInteger(keptLayout.focused) ? keptLayout.focused : -1,
      weights: Array.isArray(keptLayout.weights) && keptLayout.weights.length === kept.length ? keptLayout.weights : kept.map(() => 1) };
    state.saveDue = true;
    afterUnload(() => {
      const rec = state.keptWaiting;
      state.keptWaiting = null;
      if (core.disposed || !state.win || state.win.isDestroyed()) return;
      if (state.panes.length) { mergeSaved({ hashes: rec.hashes.concat(rec.later) }, "after reload"); return; }
      const hide = !!state.dialog || isFullPage(hashOf(state.win.webContents));
      if (hide) state.hidden = true;
      if (!restorePanes(rec.hashes, rec)) { if (!state.panes.length) state.hidden = !!state.dialog; return; }
      if (rec.later.length) mergeSaved({ hashes: rec.later }, "after reload, older chats");
      if (hide) layout(); else setHidden(false);
    });
  }
  if (state.pendingRestore && state.win) afterUnload(() => {
    if (core.disposed || !state.win || state.win.isDestroyed()) return;
    const wc = state.win.webContents, go = () => setTimeout(restoreFromDisk, 1500);
    if (wc.isLoading()) wc.once("did-finish-load", go); else go();
    setTimeout(restoreFromDisk, 20000);
  });
}
exports.dispose = () => {
  const w = state.win;
  flushPanes();
  core.disposed = true;
  clearTimeout(state.slotSoon); state.slotSoon = null;
  const rec = layoutRecord();
  globalThis.__t3splitKept = rec.hashes;
  globalThis.__t3splitKeptLayout = { weights: rec.weights, focused: rec.focused };
  globalThis.__t3splitKeptExtra = rec.later;
  state.keptWaiting = null;
  globalThis.__t3splitPendingRestore = state.pendingRestore || state.restoring || null;
  globalThis.__t3splitKeepUnverified = !!state.keepUnverifiedLayout;
  state.pendingRestore = null;
  state.restoring = null;
  globalThis.__t3splitClosing = (globalThis.__t3splitClosing || []).concat((state.outgoing || []).filter((x) => !x.wc.isDestroyed()));
  state.outgoing = [];
  globalThis.__t3splitKeptPopouts = state.popouts.map(popSaved).filter(Boolean).map((x) => Object.assign({}, x, { live: true })).concat(state.pendingPopouts || []);
  state.pendingPopouts = null;
  closeAllPopouts();
  state.popouts = [];
  if (state.paneDrag) { clearInterval(state.paneDrag.timer); state.paneDrag = null; }
  if (state.slot) {
    try { if (w && !w.isDestroyed()) w.contentView.removeChildView(state.slot); } catch {}
    try { state.slot.webContents.close(); } catch {}
    state.slot = null;
  }
  holdEnd("the add-on reloaded");
  saveCardsNow();
  closeAll();
  clearTimeout(state.saveTimer);
  clearTimeout(state.warmTimer);
  state.warmTimer = null;
  clearTimeout(state.prepTimer);
  clearTimeout(state.focusGuard);
  state.focusGuard = null;
  for (const p of state.spares.splice(0)) removePane(p);
  for (const wc of state.helpers) { try { wc.close(); } catch {} }
  state.helpers.clear();
  if (state.mainCss && alive(state.mainCss.wc)) state.mainCss.wc.removeInsertedCSS(state.mainCss.key).catch(() => {});
  state.mainCss = null;
  state.viewerFull = null;
  if (state.still) state.still.hide = null;
  state.still = null;
  if (w && !w.isDestroyed()) {
    try { w.webContents.disableDeviceEmulation(); } catch {}
    call(w.webContents, `document.documentElement.classList.remove("t3s-viewer-over")`);
    call(w.webContents, "window.__t3split.teardown()");
  }
  for (const k of ["refocusBack", "focusBackFn", "landBack"]) {
    if (state[k] && w && !w.isDestroyed()) { try { w.removeListener("focus", state[k]); } catch {} }
    state[k] = null;
  }
  clearInterval(state.watchdog);
  clearTimeout(state.stayTimer);
  clearTimeout(state.recentTimer);
  state.recentTimer = null;
  globalThis.__t3splitRecent = state.recent.slice();
  globalThis.__t3splitClosedDrafts = [...state.closedDrafts].map(([id, { opening, ...hint }]) => [id, hint]);
  for (const off of state.offs.slice().reverse()) { try { off(); } catch (e) { log(`cleanup step failed: ${e}`); } }
  state.offs = [];
  state.win = null;
};
exports.trusted = (event) => {
  const f = event && event.senderFrame;
  if (!f || !isOurUrl(f.url)) return false;
  const mine = (wc) => alive(wc) && wc.id === event.sender.id && wc.mainFrame === f;
  return state.panes.concat(state.spares, state.popouts.filter((r) => !r.gone).map((r) => r.pane)).some((p) => mine(p.view.webContents))
    || Array.from(state.helpers).some(mine);
};

core.give({ inject });
core.whole();

Object.assign(exports, { state, routeFor, splitAfter, closePane, closeAll, layout, geometry, targetAt, hashOf, renameGroup, onKey, paneDragMsg, popOut, dockPane, closePopout, syncDim, openBeside, onConsole, forkThread, forkIn, forkFocused, forkBlocked, forkBusy, forkKeyChar, chatRuns, forkLineage, forkPageNote, forkLabel, forkCtxNote, FORK_PAGE, recentRoute, recentPush, recentNow, recentSoon, toggleRecent });
exports.internals = { newChatBeside, startNoProject, newBesideFromSidebar, newNoProjectFromSidebar, newInGroupBeside, holdStart, holdEnd, holdKind, askNow,
  layoutRecord, writePanes, flushPanes, savePanesSoon, restorePanes, restoreFromDisk, mergeSaved, readSavedPanes, singleChatToSave, reopenPopouts, makePane, takePane, retire, warmSpares, openFamily, goPane, paneHash,
  navigate, until, shareOut, onMainRoute, mainCovers, setHidden, forkArm, forkForget, doRenameGroup, stillsOn, popoutOf, focusWhenShown, drawnPage, renderer: page.part("shell"), changeFolder, projectOf, draftKind, draftAsked,
  userClosePane, reopenSavedDraft, refreshComposer, refreshScheduled, notesSend };
