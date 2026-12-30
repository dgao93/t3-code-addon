"use strict";

module.exports = (core) => {
  const { state, log, alive, zoomOf, toast, sleep, ORIGIN, isOurUrl, chatKey, hashOf, isChatRoute, sameChat, installPaneMenu,
    releasePaneMenu, forkNav, viewerOff, popTitle, popPageState, closePopout, savePanesSoon, startupPane, checkStartupPane,
    startupNavigation, keepPlace, savedPaneRoute, holdPick, inSideBox, boxesOff, userInput, markDraftUse, schedulePrep } = core;
  const { warmSpares, markIdle, archiveNavigation, closePane, holderOf, focusHolder, focusWhenShown, goPage, recentSoon,
    layout, syncDim, queueLayout, railRelease, visibleFocus, guardFocus, onKey, onConsole, refreshComposer, inject } = core.later;

  function closePage(wc) {
    if (!wc || wc.isDestroyed()) return;
    releasePaneMenu(wc);
    globalThis.__t3splitClosing = (globalThis.__t3splitClosing || []).filter((x) => x && (x.wc || x) && !(x.wc || x).isDestroyed()).concat({ wc, until: Date.now() + 1600 });
    if (wc.isCrashed && wc.isCrashed()) { try { wc.close(); } catch {} return; }
    try {
      wc.once("will-prevent-unload", (e) => e.preventDefault());
      wc.close({ waitForBeforeUnload: true });
      setTimeout(() => { try { if (!wc.isDestroyed()) wc.close(); } catch {} }, 1500);
    } catch { try { wc.close(); } catch {} }
  }

  function t3Preload() {
    let prefs = {};
    try { prefs = state.win.webContents.getLastWebPreferences() || {}; } catch {}
    return prefs.preload || require("path").join(core.E.app.getAppPath(), "apps", "desktop", "dist-electron", "preload.cjs");
  }
  function boostLoad(wc) {
    try {
      const pid = wc.getOSProcessId();
      if (!pid) return;
      const os = require("os");
      if (os.getPriority(pid) > os.constants.priority.PRIORITY_NORMAL) os.setPriority(pid, os.constants.priority.PRIORITY_NORMAL);
    } catch {}
  }
  function revealing(shared) {
    const { pane, wc } = shared;
    let run = 0;
    pane.reveal = (want) => {
      const me = ++run;
      shared.wanted = want;
      let waits = 0, matched = 0, boosted = 0;
      const t0 = Date.now();
      pane.ready = false;
      pane.waitSince = t0;
      const check = async () => {
        if (core.disposed || wc.isDestroyed() || me !== run) return;
        if (pane.loading) { setTimeout(check, 100); return; }
        if (!pane.spare && Date.now() - boosted > 500) { boosted = Date.now(); boostLoad(wc); }
        const boot = startupPane(pane);
        if (boot && !boot.confirmed && !boot.timedOut) {
          const result = await checkStartupPane(pane, wc, boot);
          if (core.disposed || wc.isDestroyed() || me !== run) return;
          if (result === "timeout" || result === "slow") {
            boot.timedOut = true;
            log(`restore: ${result} for ${pane.popout ? "pop-out" : "slot "+(state.panes.indexOf(pane)+1)}, saved chat retained`);
            if (result === "timeout") toast("One chat did not finish loading. Its saved place is safe. You can reopen it from the sidebar.");
            matched = 2;
          } else if (result === "cancelled") {
            if (pane.use === boot.use && pane.want === boot.target) pane.want = null;
            want = null;
            matched = 0;
            setTimeout(check, 50);
            return;
          } else {
            matched = result === "matched" || result === "address" ? matched + 1 : 0;
            if (matched < 2) { setTimeout(check, 150); return; }
            boot.confirmed = true;
            log(`restore: ${result === "matched" ? "confirmed" : "address and editor only"} ${pane.popout ? "pop-out" : "slot "+(state.panes.indexOf(pane)+1)} after ${boot.attempts} retries`);
            savePanesSoon();
          }
        } else {
          let up = false;
          try { up = await Promise.race([wc.executeJavaScript(`!!document.querySelector('[contenteditable="true"],textarea')`), sleep(2000).then(() => false)]); } catch {}
          if (core.disposed || wc.isDestroyed() || me !== run) return;
          matched = up && (!want || sameChat(hashOf(wc), want)) ? matched + 1 : 0;
        }
        if ((matched < 2 || pane.newChatPending) && (pane.newChatPending || (++waits < 300 && Date.now() - t0 < 20000))) { setTimeout(check, 50); return; }
        if (matched < 2) log(`pane shown after ${Math.round((Date.now() - t0) / 1000)} s without its typing box seen: ${hashOf(wc)}`);
        else if (!pane.spare && Date.now() - t0 > 4000) log(`slow draw: ${((Date.now() - t0) / 1000).toFixed(1)} s for ${hashOf(wc)}`);
        pane.ready = true;
        pane.waitSince = 0;
        pane.want = null;
        if (pane.popout) {
          try { pane.view.setVisible(true); } catch {}
          popTitle(pane.popout);
          const dup = holderOf(hashOf(wc), pane);
          if (dup) { log(`duplicate chat: a reopened chat window shows ${hashOf(wc)}, already open elsewhere; window closed`); closeCopy(pane); }
          return;
        }
        if (state.panes.includes(pane) && !pane.newChatPending) {
          const twin = holderOf(hashOf(wc), pane);
          if (twin) {
            const had = state.focused === pane && !!state.win && !state.win.isDestroyed() && state.win.isFocused() && !inSideBox();
            log(`duplicate chat closed: ${hashOf(wc)}`);
            closeCopy(pane);
            if (had) focusHolder(twin);
            return;
          }
          if (isChatRoute(hashOf(wc))) pane.lastChat = hashOf(wc);
        }
        if (state.panes.includes(pane)) layout();
        else if (pane.spare) schedulePrep();
        boxesOff();
        if (state.refocus === pane) {
          state.refocus = null;
          const w = state.win;
          if (state.focused === pane && w && !w.isDestroyed()) {
            if (w.isFocused()) { if (!inSideBox()) visibleFocus(); }
            else {
              if (state.refocusBack) { try { w.removeListener("focus", state.refocusBack); } catch {} }
              const back = state.refocusBack = () => { state.refocusBack = null; setTimeout(() => { if (state.focused === pane && state.panes.includes(pane) && !w.isDestroyed() && w.isFocused() && !inSideBox()) visibleFocus(); }, 50); };
              w.once("focus", back);
            }
          }
        }
        const asked = pane.focusFrom, ask = pane.focusAsk;
        if (asked !== undefined) {
          pane.focusFrom = undefined;
          pane.focusAsk = null;
          const fresh = ask && ask.use === pane.use && ask.seq === (state.userSeq || 0) && Date.now() < ask.until;
          if (fresh && !inSideBox() && state.panes.includes(pane) && !pane.newChatPending && (state.focused === asked || state.focused === pane)) focusWhenShown(pane);
        }
      };
      check();
    };
  }
  function closeBroken(pane, why, notice) {
    log(why);
    pane.broken = true;
    keepPlace(pane);
    if (pane.popout) closePopout(pane.popout);
    else if (state.panes.includes(pane)) { closePane(pane); toast(notice); }
    else { state.spares = state.spares.filter((q) => q !== pane); removePane(pane); }
  }
  function closeCopy(pane) {
    const meant = savedPaneRoute(pane);
    if (!sameChat(meant, hashOf(pane.view.webContents))) keepPlace(pane, meant);
    if (pane.popout) closePopout(pane.popout); else closePane(pane);
  }
  const SLOW_MS = 30000, AGAIN_MS = 120000, NO_PAGE_MS = 3000;
  function loading(shared) {
    const { pane, wc } = shared;
    pane.stopLoad = () => {
      const job = pane.loading;
      pane.loading = null;
      if (!job) return;
      for (const t of [job.timer, job.slow, job.again]) clearTimeout(t);
      clearInterval(job.boost);
    };
    wc.once("destroyed", pane.stopLoad);
    const startLoad = (what, tries, delay, notice) => {
      pane.stopLoad();
      const job = pane.loading = { at: null, failed: false, isUp: false, crashed: !!delay, timer: null, slow: null, again: null, boost: null };
      const over = () => pane.loading !== job || core.disposed || wc.isDestroyed();
      let started = 0, fails = 0, hung = 0;
      job.boost = setInterval(() => { if (!pane.spare) boostLoad(wc); }, 500);
      job.slow = setTimeout(() => {
        log(`${what} still under way after ${SLOW_MS / 1000} s; its outline and its saved place stay: ${pane.dest}`);
        if (state.panes.includes(pane)) toast("A chat is still loading. It stays open, and its place is saved.");
      }, SLOW_MS);
      const load = () => {
        if (over()) return;
        clearTimeout(job.timer);
        clearTimeout(job.again);
        const me = ++started, mine = () => !over() && me === started;
        job.failed = job.isUp = false;
        job.at = pane.dest;
        const failed = (why) => {
          job.failed = true;
          log(`${what} failed (try ${++fails} of ${tries}): ${why}`);
          clearTimeout(job.timer);
          clearTimeout(job.again);
          if (fails < tries) { job.timer = setTimeout(load, 500 * fails); return; }
          pane.stopLoad();
          closeBroken(pane, `${what} did not finish after ${tries} tries: ${pane.dest}`, notice);
        };
        const expect = (since) => {
          if (!mine() || job.isUp) return;
          if (wc.isLoading()) since = Date.now();
          if (Date.now() - since >= NO_PAGE_MS) failed("aborted, and no page came after it"); else job.timer = setTimeout(() => expect(since), 500);
        };
        job.again = setTimeout(() => { hung++; log(`${what} begun again, no page yet: ${pane.dest}`); load(); }, AGAIN_MS * 2 ** hung);
        (async () => wc.loadURL(`${ORIGIN}/${pane.dest}`))().catch((e) => {
          if (!mine()) return;
          if (/ERR_ABORTED/.test(String(e))) expect(Date.now()); else failed(e);
        });
      };
      job.up = () => {
        job.isUp = true;
        clearTimeout(job.timer);
        job.timer = setTimeout(() => {
          if (over()) return;
          pane.stopLoad();
          if (pane.dest !== job.at) goPage(wc, pane.dest);
          if (!pane.ready) pane.reveal(shared.wanted);
        }, 100);
      };
      if (delay) job.timer = setTimeout(load, delay); else load();
    };
    wc.on("did-fail-load", (_e, code, _why, _url, main) => { if (main && code !== -3 && pane.loading) pane.loading.failed = true; });
    wc.on("dom-ready", () => { const job = pane.loading; if (job && job.at !== null && !job.failed) job.up(); });
    return startLoad;
  }
  function listening(shared, startLoad) {
    const { pane, wc, w } = shared;
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) core.E.shell.openExternal(url);
      return { action: "deny" };
    });
    wc.on("will-navigate", (event, url) => {
      if (isOurUrl(url)) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) core.E.shell.openExternal(url);
    });
    wc.on("dom-ready", () => {
      pane.viewer = false;
      if (state.viewerFull === pane) { viewerOff(); layout(); }
      try { wc.setZoomFactor(zoomOf(alive(w.webContents) ? w.webContents : wc)); } catch {}
      inject(wc, "pane").then(() => { pane.dimmed = undefined; pane.idle = undefined; if (pane.popout) popPageState(pane); markIdle(pane, !!pane.spare); layout(); });
    });
    wc.on("console-message", (...a) => onConsole(pane, ...a));
    wc.on("before-input-event", (event, input) => onKey(event, input, pane));
    wc.on("did-navigate-in-page", recentSoon);
    wc.on("did-navigate-in-page", () => refreshComposer(wc));
    wc.on("render-process-gone", (_e, d) => {
      const why = (d && d.reason) || "unknown";
      if (why === "clean-exit" || wc.isDestroyed()) return;
      const now = Date.now();
      pane.crashes = (pane.crashes || []).filter((t) => now - t < 120000).concat(now);
      const where = pane.popout ? "a popped-out chat" : state.panes.includes(pane) ? `pane ${state.panes.indexOf(pane)}` : pane.spare ? "a hidden spare" : "a page";
      const own = !pane.spare && !pane.popout ? (pane.want || pane.lastChat) : pane.want;
      pane.dest = own && /^#\//.test(own) ? own : /^#\//.test(hashOf(wc)) ? hashOf(wc) : "#/";
      if (pane.crashes.length >= 3) {
        const spare = !pane.popout && !state.panes.includes(pane);
        closeBroken(pane, `${where} crashed (${why}) 3 times in 2 minutes; closed`, "A chat kept crashing and was closed. Its place is saved for the next start.");
        if (spare) warmSpares();
        return;
      }
      log(`${where} crashed (${why}); loading it again: ${pane.dest}`);
      pane.ready = false;
      pane.viewer = false;
      if (state.panes.includes(pane)) queueLayout();
      shared.wanted = !pane.spare && isChatRoute(pane.dest) ? pane.dest : undefined;
      startLoad("load after a crash", 3, 300, "A chat crashed and could not load again, so it was closed. Its place is saved for the next start.");
    });
    wc.on("focus", () => {
      if (pane.spare) { log("focus left a hidden spare"); guardFocus(); return; }
      if (pane.popout) return;
      if (pane.newChatPending && state.panes.includes(pane)) { guardFocus(); return; }
      if (state.refocus && state.refocus !== pane && !pane.ready && (state.refocus.loading || Date.now() < state.refocusUntil)) return;
      if (!pane.ready && state.panes.includes(pane) && state.focused !== pane && state.panes.includes(state.focused) && state.focused.ready) {
        guardFocus();
        return;
      }
      const moved = state.focused !== pane;
      if (moved) state.focusMoved = { from: state.focused, to: pane, at: Date.now() };
      state.focused = pane; if (moved) { schedulePrep(); savePanesSoon(); }
      syncDim();
    });
    wc.on("did-navigate-in-page", () => {
      state.navAt[wc.id] = Date.now();
      archiveNavigation(pane, wc);
      if (startupNavigation(pane, wc)) return;
      if (pane.forkBack && (hashOf(wc) === pane.forkBack.hash || chatKey(hashOf(wc)) === chatKey(pane.forkBack.hash))) pane.forkBack = null;
      if (pane.want && isChatRoute(hashOf(wc)) && !pane.forkBack) pane.want = null;
      try { forkNav(pane, wc); } catch (e) { log(`fork: ${e && e.stack || e}`); }
      if (pane.spare) return;
      const h = hashOf(wc);
      if (isChatRoute(h)) {
        if (pane.trail && pane.trail !== h) log(`${pane.popout ? "a chat window" : "pane " + state.panes.indexOf(pane)} now shows ${h} (was ${pane.trail})`);
        pane.trail = h;
      }
      markDraftUse(pane, h, wc);
      const counts = pane.popout ? !pane.popout.gone : state.panes.includes(pane) && !pane.newChatPending;
      const twin = counts ? holderOf(h, pane) : null;
      if (twin && !pane.archiveCheck) {
        const li = state.lastInput, his = !li || (li.from === pane && li.what !== "a typed character" && Date.now() - li.at < 10000);
        const back = pane.lastChat;
        if (back && back !== h && !holderOf(back, pane)) {
          pane.want = back;
          wc.executeJavaScript(`location.replace(${JSON.stringify(back)}); 0`).catch(() => {});
          log(`duplicate chat: ${pane.popout ? "a chat window" : "pane " + state.panes.indexOf(pane)} moved to ${h}, open elsewhere; it went back to ${back}${his ? ", the other copy has focus" : ""}`);
          if (his) focusHolder(twin);
          return;
        }
        log(`duplicate chat closed: ${h}`);
        closeCopy(pane);
        focusHolder(twin);
        return;
      }
      if (counts && isChatRoute(h)) pane.lastChat = h;
      if (pane.popout) { popTitle(pane.popout); savePanesSoon(); return; }
      if (pane === state.focused) schedulePrep();
      if (state.panes.includes(pane)) savePanesSoon();
    });
  }
  function makePane(hash) {
    const w = state.win;
    const view = new core.E.WebContentsView({
      webPreferences: {
        preload: t3Preload(),
        backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true,
        webviewTag: true, disableHtmlFullscreenWindowResize: true,
        additionalArguments: ["--t3split-pane"],
      },
    });
    try { view.setBackgroundColor("#191919"); } catch {}
    const pane = { view, weight: 1, ready: false, want: hash, dest: hash, use: 1, waitSince: Date.now() };
    const wc = view.webContents;
    installPaneMenu(pane);
    try { view.setVisible(false); } catch {}
    const shared = { pane, wc, w, wanted: undefined };
    revealing(shared);
    const startLoad = loading(shared);
    listening(shared, startLoad);
    w.contentView.addChildView(view);
    startLoad("first load", 6, 0, "A chat could not load and was closed. Its place is saved. Open it from the sidebar, or it is back at the next start.");
    return pane;
  }
  const COVER_HTML = "data:text/html;charset=utf-8," + encodeURIComponent(`<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:#191919;overflow:hidden}
.top{position:absolute;top:0;left:0;right:0;height:43px;border-bottom:1px solid #2a2a2a}
.box{position:absolute;left:14px;right:14px;bottom:62px;height:50px;border-radius:16px;background:#262626;border:1px solid #333}
</style></head><body><div class="top"></div><div class="box"></div></body></html>`);
  function coverFor(p, bounds, show) {
    if (!p.cover) {
      if (!show) return;
      try {
        p.cover = new core.E.WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
        p.cover.setBackgroundColor("#191919");
        p.cover.webContents.loadURL(COVER_HTML).catch(() => {});
        p.cover.webContents.on("input-event", (_e, ev) => {
          const t = ev && ev.type;
          if (t !== "mouseDown" && t !== "touchStart") return;
          if (p.ready && !p.newChatPending) return;
          holdPick("a click on a loading pane's outline", p);
          userInput("cover", "a click on a loading pane's outline");
          if (state.panes.includes(p)) { p.focusFrom = state.focused; p.focusAsk = { use: p.use, seq: state.userSeq || 0, until: Date.now() + 20000 }; }
          visibleFocus();
          guardFocus();
        });
        let selfFocusLogged = false;
        p.cover.webContents.on("focus", () => {
          if (p.ready && !p.newChatPending) { try { p.view.webContents.focus(); } catch {} return; }
          if (!selfFocusLogged) { selfFocusLogged = true; log("a loading pane's outline took the keyboard; handed back, not counted as a click"); }
          visibleFocus();
          guardFocus();
        });
        p.cover.webContents.on("before-input-event", (event, input) => onKey(event, input, p));
        state.win.contentView.addChildView(p.cover);
      } catch { p.cover = null; return; }
    }
    try { p.cover.setBounds(bounds); p.cover.setVisible(show); } catch {}
  }
  function dropCover(p) {
    if (!p.cover) return;
    try { state.win && !state.win.isDestroyed() && state.win.contentView.removeChildView(p.cover); } catch {}
    try { p.cover.webContents.close(); } catch {}
    p.cover = null;
  }
  function removePane(pane) {
    if (state.rail && state.rail.from === pane) railRelease();
    if (pane.stopLoad) pane.stopLoad();
    dropCover(pane);
    try { state.win && !state.win.isDestroyed() && state.win.contentView.removeChildView(pane.view); } catch {}
    closePage(pane.view.webContents);
  }

  return { closePage, t3Preload, makePane, coverFor, dropCover, removePane };
};
