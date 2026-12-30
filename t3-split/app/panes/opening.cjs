"use strict";

module.exports = (core) => {
  const { state, log, alive, RECENT_RE, chatKey, localChatId, hashOf, isChatRoute, recentRoute, sameChat, forkLineage,
    mainCovers, setHidden, popoutShowing, focusPopout, savePanesSoon, blankStartupPage, startupPane, boxesOff, holdFresh, holdPick, landKeys,
    holdInto, stillAsked, warmSpares, takePane } = core;
  const { closePane, geometry, layout, syncDim, equalize, visibleFocus, paneTakesKeys } = core.later;

  const RECENT_MS = 400;
  state.recent = (Array.isArray(globalThis.__t3splitRecent) ? globalThis.__t3splitRecent : []).filter((route) => typeof route === "string" && RECENT_RE.test(route)).slice(0, 2);
  function focusedPane() {
    return state.panes.includes(state.focused) ? state.focused : state.panes[0];
  }
  function paneShowing(hash, except) {
    if (!isChatRoute(hash)) return null;
    return state.panes.find((q) => q !== except && !q.newChatPending && sameChat(paneHash(q), hash)) || null;
  }
  function holderOf(hash, except) {
    if (!isChatRoute(hash)) return null;
    const pane = paneShowing(hash, except);
    if (pane) return { pane };
    const popout = state.popouts.find((r) => !r.gone && r.pane !== except && sameChat(paneHash(r.pane), hash));
    if (popout) return { popout };
    if (!state.panes.length && state.win && !state.win.isDestroyed() && sameChat(hashOf(state.win.webContents), hash)) return { main: true };
    return null;
  }
  function focusHolder(t) {
    if (!t) return;
    if (t.pane) { if (state.panes.includes(t.pane)) { const w = state.win; try { if (w && !w.isDestroyed() && !w.isFocused()) { if (w.isMinimized()) w.restore(); w.focus(); } } catch {} focusPaneOf(t.pane); } }
    else if (t.popout) focusPopout(t.popout);
    else if (t.main) { const w = state.win; try { if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.focus(); } } catch {} visibleFocus(); }
  }
  function paneHash(p) {
    const h = hashOf(p.view.webContents);
    const r = startupPane(p);
    if (r && !r.timedOut && blankStartupPage(h) && (!r.confirmed || Date.now() < r.until)) return r.target;
    if (p.want && sameChat(h, p.want)) p.want = null;
    return p.want || h;
  }
  function focusWhenShown(p) {
    holdPick("another chat was opened", p);
    if (!p.ready || p.newChatPending) { p.focusFrom = state.focused; p.focusAsk = { use: p.use, seq: state.userSeq || 0, until: Date.now() + 20000 }; return; }
    p.focusFrom = undefined;
    p.focusAsk = null;
    state.focused = p;
    const w = state.win;
    const go = !state.hidden && w && !w.isDestroyed() && state.panes.includes(p)
      && (state.panes.indexOf(p) < geometry().shown || p === state.viewerFull);
    let shown = true;
    try { if (p.view.getVisible && !p.view.getVisible()) shown = false; } catch {}
    if (go && shown) {
      if (!w.isFocused() && holdFresh() && [...state.hold.from].some((wc) => alive(wc) && wc.isFocused())) w.focus();
      if (w.isFocused()) landKeys(p);
      else {
        dropLandBack();
        const back = state.landBack = () => {
          state.landBack = null;
          if (state.focused === p && paneTakesKeys(p)) landKeys(p);
        };
        w.once("focus", back);
      }
    }
    syncDim();
    savePanesSoon();
  }
  function dropLandBack() {
    if (state.landBack && state.win && !state.win.isDestroyed()) state.win.removeListener("focus", state.landBack);
    state.landBack = null;
  }
  function focusPaneOf(p) {
    const i = state.panes.indexOf(p), shown = state.panes.length ? geometry().shown : 0;
    if (i >= shown && shown > 0) { state.panes.splice(i, 1); state.panes.splice(shown - 1, 0, p); layout(); }
    state.focused = p;
    savePanesSoon();
    syncDim();
    if (state.win && state.win.isFocused()) visibleFocus();
    if (holdFresh() && paneTakesKeys(p)) holdInto(p);
  }
  function splitAfter(s, hash, given, ask) {
    const po = !given ? popoutShowing(hash) : null;
    if (po) { focusPopout(po); log(`popped out, its window brought forward: ${hash}`); return; }
    const open = !given && state.panes.length ? paneShowing(hash) : null;
    if (open) { focusPaneOf(open); log(`already open, focused instead: ${hash}`); return; }
    if (!state.panes.length && !given && isChatRoute(hash) && hash === hashOf(state.win.webContents)) { log(`already open: ${hash}`); return; }
    if (!state.panes.length) {
      const first = takePane(hashOf(state.win.webContents));
      state.panes.push(first);
      state.focused = first;
      s = 0;
    }
    const pane = given || takePane(hash);
    state.panes.splice(s + 1, 0, pane);
    if (!pane.newChatPending && (!ask || stillAsked(ask))) state.focused = pane;
    else if (!state.panes.includes(state.focused) || state.focused === pane) state.focused = state.panes[s] || state.panes[0];
    if (state.hidden) setHidden(mainCovers());
    equalize();
    layout();
    boxesOff();
    warmSpares(300);
    log(`pane opened after ${s}: ${hash} (${state.panes.length} panes)`);
    if (!given && (!ask || stillAsked(ask))) focusWhenShown(pane);
  }
  function goPage(wc, hash) { if (alive(wc)) wc.executeJavaScript(`location.hash = ${JSON.stringify(hash)}; 0`).catch(() => {}); }
  function goPane(p, hash) {
    p.want = !p.want && sameChat(hashOf(p.view.webContents), hash) ? null : hash;
    p.dest = hash;
    if (!p.loading) goPage(p.view.webContents, hash);
    if (!p.ready) p.reveal(hash);
  }
  function navigate(s, hash) {
    const po = popoutShowing(hash);
    if (po) { focusPopout(po); return; }
    if (!state.panes.length) { goPage(state.win.webContents, hash); return; }
    const p = state.panes[s];
    const open = p ? paneShowing(hash, p) : null;
    if (open) { focusPaneOf(open); return; }
    if (p?.newChatPending) { splitAfter(s, hash); closePane(p); return; }
    if (p) { goPane(p, hash); focusWhenShown(p); savePanesSoon(); }
  }
  function familyRoot(id, roots) {
    const visited = new Set();
    let root = id;
    while (root && !roots.has(root)) {
      if (visited.has(root)) return null;
      visited.add(root);
      const lineage = forkLineage(root);
      if (lineage?.error) return null;
      if (!lineage?.parent) break;
      root = lineage.parent;
    }
    root = roots.get(root) ?? root;
    for (const member of visited) roots.set(member, root);
    return root;
  }
  function openFamily(hash, main) {
    const id = localChatId(hash);
    if (!id) return false;
    const roots = new Map();
    const root = familyRoot(id, roots);
    if (!root) return false;
    const matches = route => { const other = localChatId(route); return !!other && familyRoot(other, roots) === root; };
    const same = route => chatKey(route) === chatKey(hash);
    const docked = state.panes.filter(p => !p.newChatPending && matches(paneHash(p)));
    const detached = state.popouts.filter(r => !r.gone && !r.docking && matches(paneHash(r.pane)));
    const inMain = !state.panes.length && matches(hashOf(main));
    if (!inMain && !docked.length && !detached.length) return false;

    const exact = docked.find(p => same(paneHash(p)));
    const exactPop = detached.find(r => same(paneHash(r.pane)));
    if (inMain && same(hashOf(main))) return true;
    if (!exact && exactPop) {
      focusPopout(exactPop);
      return true;
    }
    const keep = exact || (docked.includes(state.focused) && state.focused)
      || docked.find(p => localChatId(paneHash(p)) === root) || docked[0];
    const pop = !keep && !inMain ? detached[0] : null;
    const target = keep || pop?.pane;
    if (target && !same(paneHash(target))) {
      goPane(target, hash);
    }
    if (pop) focusPopout(pop);
    else if (keep) {
      focusPaneOf(keep);
      if (!keep.ready) focusWhenShown(keep);
      if (state.hidden && !state.dialog) goPage(main, hash);
    } else {
      goPage(main, hash);
    }
    return true;
  }
  function openBeside(hash) {
    if (!hash) return;
    const main = state.win.webContents;
    const go = (h) => goPage(main, h);
    if (!isChatRoute(hash)) { go(hash); return; }
    if (openFamily(hash, main)) return;
    const po = popoutShowing(hash);
    if (po) { focusPopout(po); log(`open beside: popped out, its window brought forward: ${hash}`); return; }
    if (!state.panes.length) {
      const cur = hashOf(main);
      if (sameChat(cur, hash)) return;
      if (!isChatRoute(cur) || !roomForAnother()) { go(hash); log(`open beside: main page -> ${hash}`); return; }
      splitAfter(0, hash);
      return;
    }
    const open = paneShowing(hash);
    if (open) { focusPaneOf(open); }
    else if (roomForAnother()) splitAfter(state.panes.length - 1, hash);
    else { const p = focusedPane(); navigate(state.panes.indexOf(p), hash); log(`open beside: no room, replaced the chat in focus -> ${hash}`); }
    if (state.hidden && !state.dialog) go(hash);
  }
  function recentPush(route) {
    if (!route || state.recent[0] === route) return;
    state.recent = [route, ...state.recent.filter((kept) => kept !== route)].slice(0, 2);
  }
  function recentNow() {
    const win = state.win;
    if (!win || win.isDestroyed()) return null;
    const pop = state.popouts.find((rec) => !rec.gone && !rec.docking && rec.win && !rec.win.isDestroyed() && rec.win.isFocused());
    if (pop) return recentRoute(paneHash(pop.pane));
    if (state.hidden) return null;
    if (!state.panes.length) {
      const actual = recentRoute(hashOf(win.webContents));
      const pending = state.recentNavigation;
      if (pending && actual === pending.source && Date.now() < pending.until) return pending.target;
      state.recentNavigation = null;
      return actual;
    }
    const pane = focusedPane();
    return pane && !pane.newChatPending && !pane.spare ? recentRoute(paneHash(pane)) : null;
  }
  function recentSoon() {
    if (core.disposed) return;
    clearTimeout(state.recentTimer);
    state.recentTimer = setTimeout(() => {
      state.recentTimer = null;
      if (core.disposed) return;
      if (state.paneDrag || state.drag) { recentSoon(); return; }
      recentPush(recentNow());
    }, RECENT_MS);
  }
  function toggleRecent(from) {
    const win = state.win;
    if (!win || win.isDestroyed() || !from || state.dialog || state.mainViewer || from.viewer) return;
    const fromPane = from !== "main";
    if (fromPane && (from.spare || (!from.popout && !state.panes.includes(from)))) return;
    if (state.paneDrag || state.drag || state.viewerFull || (state.hidden && !(fromPane && from.popout))) { log("Ctrl+Tab: skipped, a drag, the image viewer or Settings is showing"); return; }
    clearTimeout(state.recentTimer);
    state.recentTimer = null;
    const current = fromPane ? (from.newChatPending ? null : recentRoute(paneHash(from))) : recentNow();
    if (!current) return;
    recentPush(current);
    const target = state.recent.find((route) => route !== current);
    if (!target) { log("Ctrl+Tab: no earlier chat to go back to yet"); return; }
    const shows = (hash) => recentRoute(hash) === target;
    const pane = state.panes.find((open) => !open.newChatPending && shows(paneHash(open)));
    const pop = pane ? null : state.popouts.find((rec) => !rec.gone && !rec.docking && shows(paneHash(rec.pane)));
    if (!pane && !pop && !from.popout && (state.hidden || focusedPane()?.newChatPending)) return;
    recentPush(target);
    if (pane) { focusHolder({ pane }); log(`Ctrl+Tab: pane ${state.panes.indexOf(pane)} focused, ${target}`); return target; }
    if (pop) { focusPopout(pop); log(`Ctrl+Tab: its own window brought forward, ${target}`); return target; }
    if (from.popout) {
      if (!state.panes.length && shows(hashOf(win.webContents))) {
        focusHolder({ main: true });
        return target;
      }
      goPane(from, target);
      savePanesSoon();
      return target;
    }
    try { if (!win.isFocused()) { if (win.isMinimized()) win.restore(); win.focus(); } } catch {}
    const slot = state.panes.length ? state.panes.indexOf(focusedPane()) : 0;
    if (!state.panes.length) state.recentNavigation = { source: current, target, until: Date.now() + 1200 };
    navigate(slot, target);
    if (!state.panes.length) visibleFocus();
    log(`Ctrl+Tab: ${state.panes.length ? `pane ${slot}` : "T3's own page"} now shows ${target}`);
    return target;
  }
  function roomForAnother() {
    const g = geometry();
    return Math.max(2, state.panes.length + 1) * g.min <= g.avail;
  }

  return { focusedPane, paneShowing, holderOf, focusHolder, paneHash, focusWhenShown, dropLandBack, focusPaneOf, splitAfter, goPage, goPane,
    navigate, openFamily, openBeside, recentPush, recentNow, recentSoon, toggleRecent, roomForAnother };
};
