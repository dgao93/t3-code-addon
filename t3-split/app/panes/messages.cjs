"use strict";
const t3db = require("../../t3db.cjs");
const composer = require("../../composer.cjs");
const settings = require("../settings.cjs");
const guard = require("../../remove-guard.cjs");

module.exports = (core) => {
  const { state, log, zoomOf, call, toast, isOurUrl, hashOf, routeFor, renameGroup, RUN_RE, forkArm, FORK_LATE_MS,
    forkCtxNote, mainCovers, setHidden, popOut, dockPane, userInput, holdPick, drawnPage, cardPicked, dropBoot, newNoProjectFromSidebar, newBesideFromSidebar,
    newInGroupBeside, userClosePane, reopenSavedDraft, paneHash, splitAfter, navigate, openBeside, toggleRecent, geometry,
    layout, syncDim, sidebarMoved, queueLayout, paneDragMsg, targetAt, showTarget, resetAll, railInput, railRelease, screenX,
    onMainRoute, toggleSidebar, terminalPages } = core;
  const { refreshAllComposers, notesSend, notesResult } = core.later;

  const TAG = "__t3split__";

  const TYPES = {
    "settings"(from, msg) {
      if (from !== "main") return;
      try { if (!settings.saveSettings(msg.set)) return; }
      catch (error) { log(`settings not saved: ${error.message}`); toast("The settings could not be saved"); return refreshAllComposers(); }
      log(`settings: ${JSON.stringify(msg.set).slice(0, 600)}`);
      refreshAllComposers();
      queueLayout();
    },
    "favorite-order"(from, msg) {
      try { composer.saveFavoriteOrder(msg.order); }
      catch (error) { log(`favorite order could not be saved: ${error.message}`); toast("Could not save the Favorites order"); }
      refreshAllComposers();
    },
    "notes-send"(from, msg, fwc) {
      notesSend(fwc, msg);
    },
    "notes-off"(from, msg) {
      log(`PROBLEM: Clear and Update README will not send: ${String(msg.why).slice(0, 120)}`);
    },
    "notes-result"(from, msg) {
      notesResult(from, msg);
    },
    "file-fallback"(from, msg) {
      if (!state.fileFallbackLogged) {
        state.fileFallbackLogged = true;
        log("PROBLEM: file links: T3's own open command was not found on a page, so T3 handles those clicks there.");
      }
    },
    "part-failed"(from, msg) {
      log(`PROBLEM: the ${String(msg.name).slice(0, 40)} part did not start on a page: ${String(msg.why).slice(0, 200)}`);
    },
    "terminal-focus"(from, msg, fwc) {
      if (msg.active) terminalPages.add(fwc); else terminalPages.delete(fwc);
      if (from === "main") state.sideField = msg.field === true || undefined;
    },
    "restore-touched"(from, msg) {
      if (from?.boot) dropBoot(from);
    },
    "draft-edited"(from, msg) {
      if (from?.archiveCheck) userInput(from,"a draft edit");
    },
    "draft-picked"(from, msg) {
      if (from === "main" && typeof msg.id === "string" && /^[a-zA-Z0-9_-]+$/.test(msg.id)) {
        const hash = "#/draft/"+msg.id;
        holdPick("a draft picked in the sidebar", hash);
        state.chosenDraft = {hash,until:Date.now()+2000};
        if ((state.ignoredArchiveDraft === hash || state.ownDraft === hash) && hashOf(state.win.webContents) === hash &&
            state.panes.length && !state.hidden && !state.dialog) onMainRoute(hash);
      }
    },
    "restore-edit"(from, msg) {
      if (from === "main") state.startupEdit = true;
    },
    "user-input"(from, msg, fwc) {
      if (msg.passive !== true && msg.side !== true && drawnPage(fwc)) holdPick("a click", from === "main" ? hashOf(fwc) : from, true);
      userInput(from, "a click", msg.at, from === "main" && msg.passive === true);
    },
    "viewer"(from, msg) {
      const open = !!msg.open;
      if (from === "main") { if (!!state.mainViewer !== open) { state.mainViewer = open; log(`image viewer ${open ? "opened" : "closed"} on T3's own page`); } return; }
      if (!!from.viewer === open) return;
      if (open && from.viewerResetAt && Date.now() - from.viewerResetAt < 500) return;
      from.viewer = open;
      if (!from.spare) log(`image viewer ${open ? "opened" : "closed"} in ${from.popout ? "a chat window" : `pane ${state.panes.indexOf(from)}`}`);
      if (state.panes.includes(from)) layout();
    },
    "sidebar"(from, msg) {
      if (from === "main" && msg.right !== state.sidebarRight) { const was = state.sidebarRight; state.sidebarRight = msg.right; sidebarMoved(was); }
    },
    "dialog"(from, msg) {
      if (from === "main") { state.dialog = !!msg.open; setHidden(mainCovers()); }
    },
    "sidebar-miss"(from, msg) {
      if (from === "main") log(`T3's sidebar was not found on its page; the panes keep its last edge (${Number(msg.kept) || 0})`);
    },
    "drag-start"(from, msg) {
      if (from !== "main") return;
      state.drag = { key: msg.key, target: null };
      for (const p of state.panes) call(p.view.webContents, "window.__t3split.arm(true)");
    },
    "drag-move"(from, msg) {
      if (!state.drag) return;
      const x = screenX(from, msg.x);
      if (x == null) return;
      const t = targetAt(x);
      const prev = state.drag.target;
      if (!t || !prev || t.s !== prev.s || t.op !== prev.op) showTarget(t);
    },
    "drag-end"(from, msg) {
      state.drag = null;
      resetAll();
    },
    "drop"(from, msg) {
      if (!state.drag) return;
      const x = screenX(from, msg.x);
      const t = x != null ? targetAt(x) : state.drag.target;
      const key = msg.key || state.drag.key;
      state.drag = null;
      resetAll();
      const hash = routeFor(key);
      log(`drop ${t ? t.op + " " + t.s : "nowhere"} key=${key} -> ${hash}`);
      if (!hash || !t) return;
      if (t.op === "replace") navigate(t.s, hash);
      else if (!t.bad) splitAfter(t.s, hash);
      if (!t.bad) holdPick("a chat dropped", hash);
    },
    "section-draft"(from, msg, fwc) {
      if (from === "main") return;
      const d = msg.draft;
      if (d !== null && (!d || ![d.hash, d.groupId, d.projectId, d.env].every(v => typeof v === "string") ||
          !/^#\/draft\/[a-zA-Z0-9_-]+$/.test(d.hash) || hashOf(fwc) !== d.hash ||
          (!d.groupId && (!d.projectId || !d.env)))) return;
      from.sectionDraft = d && { hash: d.hash, groupId: d.groupId, projectId: d.projectId, env: d.env };
      syncDim();
    },
    "open-beside"(from, msg) {
      if (from !== "main") return;
      const hash = typeof msg.hash === "string" ? msg.hash : routeFor(msg.key);
      openBeside(hash);
      holdPick("a chat picked in the sidebar", hash);
    },
    "reopen-saved-draft"(from, msg) {
      if (from === "main") reopenSavedDraft(msg.id,msg.at).then(hash => holdPick("a draft picked in the sidebar",hash)).catch(() => log("draft shelf: could not open saved view"));
    },
    "held-text"(from, msg) {
      if (from === "main") cardPicked(msg.id);
    },
    "forget-closed-draft"(from, msg) {
      if (from === "main" && state.closedDrafts.get(msg.id)?.at === msg.at && Number.isFinite(msg.at)) {
        state.closedDrafts.delete(msg.id);
        syncDim();
      }
    },
    "recent-toggle"(from, msg) {
      const to = settings.isOn("recentKey") && toggleRecent(from);
      if (to) holdPick("Ctrl+Tab", to);
    },
    "close-pane"(from, msg) {
      if (from !== "main") { log(`pane ${state.panes.indexOf(from)} closed by its X: ${paneHash(from)}`); userClosePane(from); }
    },
    "undo-settle"(from, msg) {
      if (from === "main" || !state.panes.includes(from) || from.spare || from.popout) return;
      const fn = msg.t === "undo-settle" ? "undoSettle()" : msg.t === "undo-settle-t3" ? "t3Undid()" : `watchShelving(${JSON.stringify(String(msg.why || "a chat pane").slice(0, 40))}, ${JSON.stringify(String(paneHash(from) || ""))})`;
      if (msg.t === "undo-settle") log(`Ctrl+Z in pane ${state.panes.indexOf(from)}: passed to the main page's settle undo`);
      call(state.win.webContents, `window.__t3forkTree && window.__t3forkTree.${fn}`);
    },
    "pop-out"(from, msg) {
      if (from !== "main" && state.panes.includes(from)) { popOut(from); if (from.popout) holdPick("popped out", from); }
    },
    "pop-in"(from, msg) {
      if (from === "main" || !from.popout) return;
      const hash = paneHash(from);
      dockPane(from.popout);
      holdPick("docked", hash);
    },
    "fork-click"(from, msg) {
      if (from === "main" || state.panes.includes(from)) forkArm(from, typeof msg.hash === "string" ? msg.hash : null, null, typeof msg.run === "string" && RUN_RE.test(msg.run) ? msg.run : null);
    },
    "fork-ctx"(from, msg) {
      forkCtxNote(from, msg);
    },
    "folder-ctx"(from, msg) {
      if (Date.now() - (state.folderMenuBare || 0) < FORK_LATE_MS) { if (typeof msg.key === "string") log("project menu: a note came after its menu; dropped"); state.folderCtx = null; return; }
      state.folderCtx = from === "main" && typeof msg.key === "string" ? { key: msg.key.slice(0, 600), at: Date.now() } : null;
    },
    "pane-drag"(from, msg) {
      if (from !== "main" && state.panes.includes(from)) paneDragMsg(from, msg);
    },
    "new-thread-btn"(from, msg) {
      if (from === "main") { const src = "T3's New thread button"; if (state.newNoProject) newNoProjectFromSidebar(src); else newBesideFromSidebar(src); }
    },
    "new-in-group"(from, msg) {
      if (from === "main" && msg.project && typeof msg.project.environmentId === "string"
        && (typeof msg.project.projectId === "string" ||
          (msg.project.projectId === null && t3db.isSection(msg.group?.name) && msg.group.id && msg.seed))
        && (msg.group === null || (msg.group && typeof msg.group.id === "string" && typeof msg.group.name === "string"))
        && (msg.seed === null || typeof msg.seed === "string")) {
        newInGroupBeside({ environmentId: msg.project.environmentId, projectId: msg.project.projectId }, msg.group, msg.seed, typeof msg.title === "string" ? msg.title.slice(0, 60) : "");
      }
    },
    "toggle-sidebar"(from, msg) {
      if (from !== "main") toggleSidebar();
    },
    "rename-group"(from, msg) {
      if (from === "main" && typeof msg.key === "string" && typeof msg.title === "string" && msg.title.trim()) {
        renameGroup(msg.key, msg.title.trim().slice(0, 48), typeof msg.old === "string" ? msg.old : null);
      }
    },
    "divider-down"(from, msg) {
      const i = state.panes.indexOf(from);
      railRelease();
      if (i !== 0 || state.sidebarRight < 8) return;
      const x = screenX(from, msg.x), y = from.view.getBounds().y + msg.y * zoomOf(from.view.webContents);
      if (x == null || !Number.isFinite(y)) return;
      state.rail = { from, x0: x, y: Math.round(y), down: false };
    },
    "divider-up"(from, msg) {
      if (state.rail && state.rail.from === from) railRelease();
    },
    "divider"(from, msg) {
      const i = state.panes.indexOf(from);
      if (state.rail && state.rail.from === from && i !== 0) railRelease();
      if (i === 0 && state.rail && state.rail.from === from) {
        const r = state.rail, x = Number.isFinite(msg.x) ? screenX(from, msg.x) : null;
        if (x == null) return;
        if (!r.down) {
          r.lastX = x;
          if (r.checking || r.bad || Math.abs(x - r.x0) < 3) return;
          r.checking = true;
          const zm = zoomOf(state.win.webContents);
          state.win.webContents.executeJavaScript(`(() => { const s = window.__t3split && window.__t3split.sidebarRight(); if (!(s >= 8)) return -1; const el = document.elementFromPoint(s - 4, ${r.y} / ${zm}); return el && el.closest('[data-slot="sidebar-rail"]') ? s : -1; })()`).then((s) => {
            r.checking = false;
            if (state.rail !== r) return;
            if (!(s >= 8)) { r.bad = true; log("sidebar resize: T3's handle not found at the sidebar's edge; this drag does nothing"); return; }
            r.hx = Math.round((s - 4) * zm);
            railInput("mouseMove", r.hx, r.y); railInput("mouseDown", r.hx, r.y);
            r.down = true;
            r.last = Math.round(r.hx + (r.lastX - r.x0));
            railInput("mouseMove", r.last, r.y);
          }).catch(() => { r.checking = false; r.bad = true; });
          return;
        }
        r.last = Math.round(r.hx + (x - r.x0));
        railInput("mouseMove", r.last, r.y);
        return;
      }
      if (i < 1) return;
      const g = geometry();
      const x = Number.isFinite(msg.x) ? screenX(from, msg.x) : msg.screenX - state.win.getContentBounds().x;
      if (x == null) return;
      if (i >= g.shown) return;
      const span = g.px[i - 1] + g.px[i];
      const left = Math.max(g.min, Math.min(span - g.min, x - g.edges[i - 1]));
      const px = g.px.slice();
      px[i - 1] = left;
      px[i] = span - left;
      const total = state.panes.slice(0, px.length).reduce((a, p) => a + (p.weight || 1), 0);
      state.panes.forEach((p, k) => { if (k < px.length) p.weight = (px[k] * total) / g.avail; });
      queueLayout();
    },
  };
  TYPES["undo-settle-t3"] = TYPES["shelf-watch"] = TYPES["undo-settle"];
  const DOES = new Map(Object.entries(TYPES));

  function onConsole(from, event, level, message) {
    const text = typeof message === "string" ? message : event && event.message;
    if (typeof text !== "string" || !text.startsWith(TAG)) return;
    if (!state.win || state.win.isDestroyed()) return;
    const fwc = from === "main" ? state.win.webContents : from && from.view && from.view.webContents;
    const frame = event && event.frame;
    if (!fwc || fwc.isDestroyed() || !frame || frame.parent || frame !== fwc.mainFrame || !isOurUrl(frame.url)) {
      if (!state.frameWarned) { state.frameWarned = true; log(`page message from a frame other than T3's own page ignored (${frame === undefined ? "no frame named" : String(frame && frame.url).slice(0, 80)})`); }
      return;
    }
    let msg;
    try { msg = JSON.parse(text.slice(TAG.length)); } catch { return; }
    if (!msg) return;
    if (msg.t === "rmg-count" || msg.t === "rmg-log") { try { guard.onMessage(from, msg); } catch (e) { log(`remove guard message: ${e}`); } return; }
    const does = DOES.get(msg.t);
    if (does) does(from, msg, fwc);
  }

  return { onConsole };
};
