"use strict";

module.exports = (core) => {
  const { state, log, alive, call } = core;
  const { focusedPane, geometry } = core.later;

  function viewerBounds(g) {
    const [W, fullH] = state.win.getContentSize();
    return { x: 0, y: g.top, width: W, height: Math.max(0, fullH - g.top) };
  }
  function viewerPick(g) {
    if (state.hidden || state.paneDrag || !g.shown) return null;
    const ok = (p, keep) => {
      if (!p || !p.viewer || !p.ready || p.spare || p.popout || !alive(p.view.webContents)) return false;
      const i = state.panes.indexOf(p);
      return i >= 0 && (keep || i < g.shown);
    };
    if (ok(state.viewerFull, true)) return state.viewerFull;
    return [focusedPane(), ...state.panes].find((p) => ok(p, false)) || null;
  }
  function paneOnScreen(p) {
    if (!p || state.hidden || !state.win || state.win.isDestroyed()) return false;
    const i = state.panes.indexOf(p);
    if (i < 0) return false;
    return p === state.viewerFull || i < geometry().shown;
  }
  function viewerFit(g) {
    const p = viewerPick(g);
    const was = state.viewerFull || null;
    if (!p) { viewerOff(); return null; }
    if (was === p) return p;
    if (was) viewerOff();
    state.viewerFull = p;
    call(p.view.webContents, "window.__t3split.viewerFull && window.__t3split.viewerFull(true)");
    call(state.win.webContents, `document.documentElement.classList.add("t3s-viewer-over")`);
    log(`image viewer: pane ${state.panes.indexOf(p)} spread over the window`);
    return p;
  }
  function viewerOff() {
    const was = state.viewerFull;
    if (!was) return;
    state.viewerFull = null;
    call(was.view.webContents, "window.__t3split.viewerFull && window.__t3split.viewerFull(false)");
    if (state.win && !state.win.isDestroyed()) call(state.win.webContents, `document.documentElement.classList.remove("t3s-viewer-over")`);
    const i = state.panes.indexOf(was);
    log(i >= 0 ? `image viewer: pane ${i} back in its place` : "image viewer: its pane left the split; marks taken off");
  }
  function viewerFor(pane) {
    if (pane && pane.popout) return pane.viewer && alive(pane.view.webContents) ? pane : null;
    const f = state.viewerFull;
    if (f && alive(f.view.webContents)) return f;
    if (pane && !pane.spare && pane.viewer && alive(pane.view.webContents) && paneOnScreen(pane)) return pane;
    if (state.mainViewer && (!pane || state.hidden || !state.panes.length)) return "main";
    return null;
  }
  function mainViewerGone(why) {
    if (!state.mainViewer) return;
    state.mainViewer = false;
    log(`image viewer on T3's own page: flag cleared, the page ${why}`);
  }
  function viewerReset(p) {
    if (!p) return;
    if (state.viewerFull === p) viewerOff();
    if (alive(p.view.webContents)) call(p.view.webContents, "(window.__t3split.closeViewer && window.__t3split.closeViewer(), window.__t3split.viewerFull && window.__t3split.viewerFull(false))");
    p.viewer = false;
    p.viewerResetAt = Date.now();
  }
  function closeViewerIn(v) {
    const wc = v === "main" ? state.win && !state.win.isDestroyed() && state.win.webContents : v.view.webContents;
    if (!alive(wc)) return;
    call(wc, "window.__t3split.closeViewer && window.__t3split.closeViewer()");
    state.vClosedAt = Date.now();
    log(`image viewer: Escape closed it in ${v === "main" ? "T3's own page" : v.popout ? "a chat window" : `pane ${state.panes.indexOf(v)}`}`);
  }

  return { viewerBounds, paneOnScreen, viewerFit, viewerOff, viewerFor, mainViewerGone, viewerReset, closeViewerIn };
};
