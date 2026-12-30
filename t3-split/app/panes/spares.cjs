"use strict";

module.exports = (core) => {
  const { state, MIN_PANE, alive, zoomOf, call, hashOf, isChatRoute, forkForget, viewerReset, openSomewhere, schedulePrep,
    makePane, dropCover, removePane } = core;
  const { focusedPane, goPage, guardFocus } = core.later;

  state.spares = [];
  function spareTarget() { return state.win && !state.win.isDestroyed() ? (state.panes.length ? 1 : 2) : 0; }
  const owed = (p) => p.askedNew && !p.prepping && !/^#\/draft\//.test(hashOf(p.view.webContents));
  function dropDeadSpares() {
    for (const p of state.spares.filter((q) => !alive(q.view.webContents) || owed(q))) { state.spares.splice(state.spares.indexOf(p), 1); removePane(p); }
  }
  function warmSpares(delay = 1500) {
    if (state.warmTimer) return;
    state.warmTimer = setTimeout(() => {
      state.warmTimer = null;
      const w = state.win;
      if (!w || w.isDestroyed()) return;
      dropDeadSpares();
      while (state.spares.length > spareTarget()) {
        const extra = state.spares.find((p) => !p.draftProject && !p.prepping) || state.spares.find((p) => !p.prepping);
        if (!extra) break;
        state.spares.splice(state.spares.indexOf(extra), 1);
        removePane(extra);
      }
      const h = hashOf(w.webContents);
      let b = { width: 800, height: 900 };
      try { b = w.getContentBounds(); } catch {}
      while (state.spares.length < spareTarget()) {
        const p = makePane(isChatRoute(h) ? h : "#/");
        p.spare = true;
        guardFocus();
        p.view.webContents.once("did-finish-load", guardFocus);
        try { p.view.setBounds({ x: 0, y: 0, width: Math.max(MIN_PANE, Math.floor(b.width / 2)), height: b.height }); } catch {}
        state.spares.push(p);
      }
    }, delay);
  }
  function dismissDialogs(wc) {
    call(wc, `(() => {
    if (!location.hash.startsWith("#/draft/")) return;
    const open = document.querySelectorAll('[role="dialog"]:is([data-open], [data-state="open"])');
    for (const d of open) d.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: false, cancelable: true }));
    if (open.length) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: false, cancelable: true }));
  })()`);
  }
  function takePane(hash, exactSpare, fresh = false) {
    if (fresh) return makePane(hash);
    dropDeadSpares();
    const ok = (p) => p.ready && !p.prepping && alive(p.view.webContents);
    let i = exactSpare ? state.spares.indexOf(exactSpare) : state.spares.findIndex((p) => ok(p) && !p.draftProject);
    if (exactSpare && (i < 0 || !ok(exactSpare) || hashOf(exactSpare.view.webContents) !== hash)) return null;
    if (i < 0) i = state.spares.findIndex(ok);
    if (i < 0) return makePane(hash);
    const p = state.spares.splice(i, 1)[0];
    if (p.stopLoad) p.stopLoad();
    p.spare = false;
    p.use = (p.use || 0) + 1;
    p.lastChat = null;
    p.draftProject = null;
    viewerReset(p);
    markIdle(p, false);
    const wc = p.view.webContents;
    dismissDialogs(wc);
    p.want = hash;
    if (hashOf(wc) !== hash) {
      goPage(wc, hash);
      p.reveal(hash);
    } else if (isChatRoute(hash)) p.lastChat = hash;
    try { wc.setZoomFactor(zoomOf(state.win.webContents)); } catch {}
    return p;
  }
  function markIdle(p, on) {
    if (p.idle === on || !alive(p.view.webContents)) return;
    p.idle = on;
    call(p.view.webContents, `document.documentElement.classList.toggle("t3s-idle", ${on})`);
  }
  function retire(pane) {
    pane.boot = null;
    pane.use = (pane.use || 0) + 1;
    pane.lastChat = null;
    const wc = pane.view.webContents;
    if (alive(wc) && wc.isFocused() && state.win?.isFocused() && !state.hidden && !state.dialog) {
      const fp = state.panes.length ? focusedPane() : null;
      const next = fp && fp !== pane ? fp.view.webContents : state.win.webContents;
      try {
        next.focus();
        if (fp?.ready && !fp.newChatPending && !state.hold && !state.paneDrag) {
          call(next, `(() => {
          if (!document.hasFocus() || document.querySelector('[role="dialog"],[role="menu"]') ||
              window.getSelection()?.isCollapsed === false) return;
          const a = document.activeElement;
          if (a !== document.body && !a?.matches('[data-draft-project-trigger],header button:has([data-slot="workspace-breadcrumb-text"])')) return;
          document.querySelector('[data-chat-composer-form] [contenteditable="true"],[data-chat-composer-form] textarea')?.focus({preventScroll:true});
        })()`);
        }
      } catch {}
    }
    dropDeadSpares();
    if (!alive(pane.view.webContents) || pane.broken || pane.loading?.crashed || owed(pane)) { removePane(pane); return; }
    if (state.spares.length >= spareTarget()) {
      const old = state.spares.find((p) => !p.draftProject && !p.prepping);
      if (!old) { removePane(pane); return; }
      state.spares.splice(state.spares.indexOf(old), 1);
      removePane(old);
    }
    dropCover(pane);
    pane.spare = true;
    viewerReset(pane);
    forkForget(pane.view.webContents);
    pane.forkBack = null;
    pane.newChatPending = false;
    pane.focusFrom = undefined;
    pane.want = null;
    pane.weight = 1;
    pane.trail = null;
    pane.archiveInputAt = 0;
    pane.draftProject = null;
    const h = hashOf(pane.view.webContents);
    const project = Object.keys(state.draftByProject).find((k) => state.draftByProject[k] === h);
    if (project && !openSomewhere(h)) { pane.draftProject = project; pane.draftHash = h; }
    try { pane.view.setVisible(false); } catch {}
    markIdle(pane, true);
    state.spares.push(pane);
    schedulePrep();
  }

  return { warmSpares, takePane, markIdle, retire };
};
