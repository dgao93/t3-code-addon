"use strict";

module.exports = (core) => {
  const { state, log, alive, call, sleep, hashOf, isFullPage } = core;
  const { viewerOff, paneHash, geometry, layout, syncDim, showStrip, pdAbort, railRelease } = core.later;

  function mainCovers() {
    return !!state.dialog || (state.panes.length > 0 && isFullPage(hashOf(state.win.webContents)));
  }

  const STILL_MS = 600;
  function stillPlaces() {
    const g = geometry(), left = g.sb / g.z;
    return { left, top: 0, width: g.avail / g.z, height: g.H / g.z, panes: state.panes.slice(0, g.shown),
      list: state.panes.slice(0, g.shown).map((p, i) => ({ x: (g.edges[i] - g.sb) / g.z, y: g.top / g.z, w: g.px[i] / g.z, h: (g.H - g.top) / g.z })) };
  }
  function stillsOn(hide) {
    const job = state.still = { hide, shown: 0 };
    const finish = () => { const f = job.hide; job.hide = null; if (f && state.hidden && !core.disposed && state.win && !state.win.isDestroyed()) f(); };
    const work = async () => {
      const { panes, list, ...box } = stillPlaces();
      const shots = await Promise.all(panes.map(async (p) => {
        if (!p.ready || !alive(p.view.webContents)) return "";
        try {
          const image = await p.view.webContents.capturePage();
          return image.isEmpty() ? "" : `data:image/jpeg;base64,${image.toJPEG(80).toString("base64")}`;
        } catch { return ""; }
      }));
      if (state.still !== job || !job.hide || !shots.some(Boolean)) return;
      job.shown = panes.length;
      const ok = await state.win.webContents.executeJavaScript(`!!window.__t3split && window.__t3split.stills(${JSON.stringify({ ...box, list: list.map((s, i) => ({ ...s, src: shots[i] })) })})`);
      if (!ok) { job.shown = 0; log("dialog: no pictures of the chats, they could not be placed under it"); }
    };
    Promise.race([work().catch((e) => log(`dialog: no pictures of the chats: ${e && e.message || e}`)), sleep(STILL_MS)]).then(finish);
  }
  function stillsOff(wait) {
    const job = state.still;
    if (!job) return;
    state.still = null;
    const hide = job.hide;
    job.hide = null;
    if (hide && state.hidden) hide();
    const clear = () => { if (!state.still && state.win && !state.win.isDestroyed()) call(state.win.webContents, "window.__t3split.stills(null)"); };
    if (wait) setTimeout(clear, wait); else clear();
  }
  function setHidden(v) {
    if (v) railRelease();
    const pictured = v && state.dialog && state.panes.length > 0 && !isFullPage(hashOf(state.win.webContents));
    if (v && !pictured) stillsOff(0);
    if (state.hidden === v) return;
    const spread = !!state.viewerFull;
    state.hidden = v;
    log(`panes ${v ? "hidden: Settings or a dialog showed" : "shown again"} (${state.panes.map(paneHash).join(", ")})`);
    if (v) pdAbort("Settings or a dialog showed");
    if (v) viewerOff();
    if (v) {
      const hide = () => {
        for (const p of state.panes) { p.view.setVisible(false); if (p.cover) p.cover.setVisible(false); }
        call(state.win.webContents, `document.documentElement.classList.remove("t3s-panes-shown")`);
        syncDim();
        showStrip();
      };
      if (pictured && !spread) stillsOn(hide); else hide();
      return;
    }
    layout();
    syncDim();
    showStrip();
    stillsOff(150);
  }

  return { mainCovers, stillPlaces, stillsOn, setHidden };
};
