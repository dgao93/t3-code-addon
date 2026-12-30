"use strict";
const t3db = require("../../t3db.cjs");
const forkTree = require("../../forktree.cjs");

module.exports = (core) => {
  const { state, log, alive, call, sleep, js, hashOf, routeFor, isChatRoute, sameChat, withDb, holdStart, holdRefuse, holdJoin, holdDraft,
    holdDrop, newChatIn, holdFail, holdLand, popoutOf, tell, askNow, canFocus, projectOf, settledProject, draftKind, openDrafts, usedDrafts,
    clickNewThread, schedulePrep, chatKey } = core;
  const { takePane, closePane, focusedPane, paneShowing, holderOf, paneHash, splitAfter,
    roomForAnother } = core.later;

  function newChatOpening() {
    const now = Date.now();
    if (state.newChatBusy && now - (state.newChatBusyAt || 0) < 15000) return true;
    state.newChatBusy = false;
    let busy = false;
    for (const q of state.panes.slice()) {
      if (!q.newChatPending) continue;
      if (now - (q.pendingSince || 0) < 45000) { busy = true; continue; }
      q.newChatPending = false;
      const h = hashOf(q.view.webContents);
      if (paneShowing(h, q)) { closePane(q); log("new chat: one stuck for 45 seconds was let go; pane closed"); }
      else { q.reveal(h); log("new chat: one stuck for 45 seconds was let go; pane kept"); }
    }
    return busy;
  }
  function watchdog() {
    if (core.disposed || !state.win || state.win.isDestroyed()) return;
    newChatOpening();
    const now = Date.now();
    const live = new Set([state.win.webContents, ...state.panes, ...state.spares, ...state.popouts.map((r) => r.pane)]
      .map((x) => (x && x.view ? x.view.webContents : x)).filter(alive).map((x) => x.id));
    for (const id of Object.keys(state.navAt)) if (!live.has(Number(id))) delete state.navAt[id];
    const known = Object.keys(state.projectByHash);
    for (const h of known.slice(0, Math.max(0, known.length - 500))) delete state.projectByHash[h];
    for (const p of state.panes.slice()) {
      if (p.ready || p.loading || p.newChatPending || !alive(p.view.webContents)) { p.stuckSince = 0; continue; }
      if (!p.stuckSince) { p.stuckSince = now; continue; }
      if (now - p.stuckSince < 60000) continue;
      p.stuckSince = now;
      log(`watchdog: pane ${state.panes.indexOf(p)} still loading after a minute; checking it again (${hashOf(p.view.webContents)})`);
      p.reveal();
    }
  }
  let busy = null;
  function busyNow(ask) { busy = ask; state.newChatBusy = true; state.newChatBusyAt = Date.now(); }
  function busyOver(ask) { if (busy === ask) state.newChatBusy = false; }
  function pendingNow(p, ask) {
    p.newChatPending = p.askedNew = true;
    p.pendingSince = Date.now();
    newChatIn(p, ask);
  }
  function joins(kind, what, page) {
    if (!newChatOpening()) return false;
    if (holdJoin(kind, page)) { log(`${what}: the same new chat is still opening; typing is held for it`); return true; }
    log(`${what}: another new chat was still opening; it makes room for this one`);
    busy = null;
    state.newChatBusy = false;
    for (const q of state.panes.slice()) if (q.newChatPending) closePane(q);
    return false;
  }
  const isDraft = (hash) => /^#\/draft\//.test(hash), isSent = (hash) => isChatRoute(hash) && !isDraft(hash);
  const sentIn = (project) => [state.threadByProject[project], ...Object.keys(state.projectByHash).filter((h) => state.projectByHash[h].key === project).reverse()]
    .find((h) => h && isSent(h) && threadLive(chatKey(h)) !== false) || null;
  function paneForNew(s, source, start, ask, used) {
    if (!state.panes.length) { const first = takePane(source, null, used.has(source)); state.panes.push(first); state.focused = first; s = 0; }
    const p = takePane(start, null, used.size > 0);
    pendingNow(p, ask);
    p.reveal(start);
    splitAfter(s, start, p);
    return { p, s };
  }
  function withUsed(ask, go) {
    if (!openDrafts().length) { go(new Set()); return; }
    busyNow(ask);
    usedDrafts().then((used) => { if (busy === ask && state.win && !state.win.isDestroyed() && !full()) go(used); }).finally(() => busyOver(ask));
  }
  function full() {
    if (roomForAnother()) return false;
    log("new chat: no room for another pane any more");
    if (state.hold && !state.hold.failed) holdFail("no room for another pane any more", NO_ROOM); else tell(NO_ROOM);
    return true;
  }
  const newKind = (hash) => state.newNoProject ? "no project" : `the project of ${hash}`;
  function refuse(ask, what, from, why, say) {
    log(`${what}: skipped, ${why}`);
    holdRefuse(ask, what, from, why, say);
  }
  async function t3sOwn(ask, what, kind, from, press) {
    const main = state.win.webContents, was = hashOf(main), blank = /^#\/draft\//;
    const came = () => blank.test(hashOf(main)) && !sameChat(hashOf(main), was), over = () => busy !== ask || !alive(main);
    busyNow(ask);
    holdStart(ask, what, from, kind);
    try {
      const want = state.newNoProject ? Promise.resolve({ none: true }) : projectOf(main).then((p) => p && p.key ? { key: p.key } : null);
      if (press) call(main, T3_CTRL_N);
      for (const until = Date.now() + (blank.test(was) ? 1500 : 10000); !over() && !came() && Date.now() < until;) await sleep(50);
      const hash = hashOf(main), asked = await want;
      if (over()) return;
      if (!blank.test(hash)) { holdFail("T3 did not open a new chat", "T3 did not open a new chat"); return; }
      goToDraft(hash, ask, what, asked);
    } catch (e) { log(`${what} failed: ${e && e.stack || e}`); if (!over()) holdFail("the new chat failed", "Could not start the new chat"); } finally { busyOver(ask); }
  }
  async function loaded(p, gone) { while (p.loading && !gone()) await sleep(50); }
  function newChatBeside(event, input, pane) {
    const main = state.win.webContents;
    const ask = askNow();
    const what = "new chat beside", sender = event && event.sender, foreign = sender !== main;
    if (input.isAutoRepeat) { if (state.panes.length || state.hold || newChatOpening()) event.preventDefault(); return; }
    const from = () => { const p = state.panes.includes(pane) ? pane : state.panes.length ? focusedPane() : null; return { src: p, hash: p ? paneHash(p) : hashOf(main) }; };
    const no = (why, say, chat) => {
      if (chat || popoutOf(sender)) { event.preventDefault(); refuse(ask, what, sender, why, say); return; }
      log(`${what}: skipped, ${why}`);
      if (state.hidden) { event.preventDefault(); tell(say); }
    };
    if (state.hidden) return no("Settings or a dialog is showing", CLOSE_FIRST);
    const asked = from().hash;
    if (isChatRoute(asked) && joins(newKind(asked), what, sender)) { event.preventDefault(); return; }
    const { src, hash } = from(), srcWc = src ? src.view.webContents : main, kind = newKind(hash);
    const own = () => { if (foreign) event.preventDefault(); t3sOwn(ask, what, kind, sender, foreign); };
    if (!isChatRoute(hash)) return no(`not a chat page (${hash})`, src ? "Click into a chat first" : "Open a chat in the main window first", src);
    if (!roomForAnother()) return src ? no("no room for another pane", NO_ROOM, src) : own();
    event.preventDefault();
    busyNow(ask);
    const end = () => Math.max(0, state.panes.length - 1);
    const s = end();
    holdStart(ask, "Ctrl+N", sender, kind);
    if (state.newNoProject) { startNoProject(src, hash, what, ask); return; }
    Promise.all([Promise.race([projectOf(srcWc, true), sleep(300).then(() => projectOf(srcWc))]), usedDrafts()]).then(([from, used]) => {
      if (!state.win || busy !== ask) return;
      const project = from && from.key, want = project ? { key: project } : null;
      const spare = project && state.spares.find((p) => p.draftProject === project && hashOf(p.view.webContents) === p.draftHash);
      const last = spare ? spare.draftHash : project && state.draftByProject[project], blank = used.has(last) ? null : last;
      if (holderOf(blank)) { goToDraft(blank, ask, what, want); log(`${what}: blank chat already open, focused it`); return; }
      const start = isDraft(hash) ? used.has(hash) ? sentIn(project) : null : hash;
      if ((spare && blank || start) && full()) return;
      const ready = spare && blank && takePane(blank, spare);
      if (ready) {
        splitAfter(end(), blank, ready, ask);
        newChatAt(ready, blank, ask, what, want);
        log(`${what} ${s}: ${from.label} (ready)`);
        return;
      }
      if (!start) {
        goToDraft(hash, ask, what, want);
        log(`${what}: this project's blank chat is the one open; stayed there`);
        return;
      }
      slowNewChat(end(), hash, start, from, ask, used);
    }).catch((e) => { if (busy !== ask) return; log(`${what} failed: ${e && e.stack || e}`); holdFail("the new chat failed", "Could not start the new chat"); })
      .finally(() => { busyOver(ask); schedulePrep(); });
  }
  function goToDraft(hash, ask, what, want) {
    const t = holderOf(hash);
    if (!t) { holdFail("the blank chat is no longer open"); return; }
    holdDraft(hash, want, ask);
    if (t.pane) newChatIn(t.pane, ask);
    if (!canFocus(ask, what)) return;
    holdLand();
  }
  function newChatAt(p, hash, ask, what, want) {
    p.askedNew = false;
    if (!holderOf(hash, p)) {
      newChatIn(p, ask);
      holdDraft(hash, want, ask);
      if (canFocus(ask, what)) holdLand();
      return true;
    }
    newChatIn(null, ask);
    closePane(p);
    goToDraft(hash, ask, what, want);
    return false;
  }
  function readNewChatKey() {
    try {
      const f = require("path").join(require("os").homedir(), ".t3", "userdata", "keybindings.json");
      const list = JSON.parse(require("fs").readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
      let cmd = null;
      for (const b of Array.isArray(list) ? list : []) {
        const k = String((b && b.key) || "").toLowerCase().replace(/\s+/g, "");
        if ((k === "mod+n" || k === "ctrl+n") && !/(^|[^!])terminalFocus/.test(String(b.when || ""))) cmd = String(b.command || "");
      }
      return cmd === "chat.newWithoutProject";
    } catch (e) { log(`keybindings.json not read, Ctrl+N stays in the project: ${e && e.message || e}`); return false; }
  }
  function startNoProject(src, hash, from, ask) {
    const srcWc = src ? src.view.webContents : state.win.webContents;
    busyNow(ask);
    return Promise.all([isDraft(hash) ? draftKind(srcWc, hash) : "project", usedDrafts()]).then(([kind, used]) => {
      if (!state.win || state.win.isDestroyed() || busy !== ask) return;
      if (src && !state.panes.includes(src)) { log(`${from}: skipped, the chat it came from was closed`); holdFail("the chat it came from was closed", "The chat it came from was closed; nothing started"); return; }
      if (kind !== "project" && !used.has(hash)) {
        log(`${from}: already in a blank chat ${kind === "unknown" ? "whose project could not be read" : "without a project"}; stays there`);
        goToDraft(hash, ask, from, { none: true });
        return;
      }
      if (full()) return;
      const start = (used.has(hash) && state.panes.map(paneHash).find(isSent)) || hash;
      noProjectChat(Math.max(0, state.panes.length - 1), hash, start, ask, used);
    }).catch((e) => { if (busy !== ask) return; log(`${from} failed: ${e && e.stack || e}`); holdFail("the new chat failed", "Could not start the new chat"); }).finally(() => busyOver(ask));
  }
  function noProjectChat(at, source, hash, ask, used) {
    const { p, s } = paneForNew(at, source, hash, ask, used), wc = p.view.webContents, use = p.use;
    const gone = () => wc.isDestroyed() || !state.panes.includes(p) || p.use !== use;
    (async () => {
      let drawn = false, out = null, other = null;
      await loaded(p, gone);
      const until = Date.now() + 10000;
      for (let i = 0; i < 200 && !gone() && !drawn && Date.now() < until; i++) {
        try { drawn = await Promise.race([wc.executeJavaScript(`location.hash === ${JSON.stringify(hash)} && !!document.querySelector('[contenteditable="true"],textarea')`), sleep(2000).then(() => false)]); } catch {}
        if (!drawn) await sleep(50);
      }
      if (drawn && !gone()) {
        const until2 = Date.now() + 10000;
        for (let k = 0; k < 3 && !out && !other && !gone() && Date.now() < until2; k++) {
          if (k) log(`new chat beside: no chat without a project yet; Ctrl+N again (${k + 1} of 3)`);
          await js(wc, `${T3_CTRL_N}; 0`);
          const next = k < 2 ? Math.min(until2, Date.now() + 1200) : until2;
          while (!gone() && Date.now() < next) {
            const h = hashOf(wc);
            if (isChatRoute(h) && !sameChat(h, hash)) { if (h.startsWith("#/draft/")) out = h; else other = h; break; }
            await sleep(50);
          }
        }
      }
      if (gone()) return;
      p.newChatPending = false;
      p.reveal(hashOf(wc));
      if (!out) { const shut = failedPane(p, hash); log(`new chat beside: T3 ${other ? `went to another chat (${other})` : "did not open a chat without a project"}; ${shut ? "pane closed" : "pane kept"}`); tell("T3 did not open a new chat without a project"); return; }
      if (newChatAt(p, out, ask, "new chat beside", { none: true })) log(`new chat beside ${s}: no project, ${out}`);
      else { log("new chat beside: chat without a project already open, focused it"); tell("A blank chat without a project is already open; focused it"); }
    })().catch((e) => {
      if (gone()) { log(`new chat beside, no project, stopped: its pane was closed or reused meanwhile: ${e && e.message || e}`); return; }
      p.newChatPending = false;
      let shut = false;
      try { shut = failedPane(p, hash); if (!shut && state.panes.includes(p)) p.reveal(hashOf(wc)); } catch {}
      log(`new chat beside, no project, failed${shut ? "; pane closed" : ""}: ${e && e.stack || e}`);
      tell("Could not start the new chat");
    });
  }
  function failedPane(p, source) {
    const current = state.panes.includes(p) ? paneHash(p) : null;
    const close = !!current && (sameChat(current, source) || !!paneShowing(current, p));
    if (close) closePane(p);
    else holdDrop(p, p.use, "the new chat did not open");
    return close;
  }
  const T3_CTRL_N = `(document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", keyCode: 78, ctrlKey: true, bubbles: true, cancelable: true, composed: true }))`;
  function newNoProjectFromSidebar(from) {
    const ask = askNow(), what = `new chat from ${from}`;
    if (sideCovered(what) || joins("no project", what)) return;
    if (!state.panes.length) { t3sOwn(ask, what, "no project", null, true); return; }
    const src = focusedPane(), hash = src ? paneHash(src) : null;
    if (sideSkip(ask, what, src, hash)) return;
    holdStart(ask, `a + in ${from}`, null, "no project");
    startNoProject(src, hash, what, ask);
  }
  const CLOSE_FIRST = "Close Settings or the open dialog first";
  const NO_ROOM = "No room for another pane. Close one, or make the window wider.";
  function sideCovered(what) {
    if (state.hidden) { log(`${what}: skipped, Settings or a dialog is showing`); tell(CLOSE_FIRST); }
    return state.hidden;
  }
  function sideSkip(ask, what, src, hash) {
    if (!roomForAnother()) { refuse(ask, what, null, "no room for another pane", NO_ROOM); return true; }
    if (!src || (hash !== undefined && !isChatRoute(hash))) { refuse(ask, what, null, `the chat in focus is not a chat page (${hash})`, "Click into a chat first"); return true; }
    return false;
  }
  function threadLive(key) {
    const m = /^([0-9a-f-]{36}):(.+)$/i.exec(String(key || ""));
    const id = m ? m[2] : String(key || "");
    if (!id || (m && m[1].toLowerCase() !== t3db.localEnv())) return null;
    try {
      return withDb((db) => {
        const r = db.prepare("select archived_at, deleted_at from orchestration_v2_projection_threads where thread_id = ?").get(id);
        return !!r && r.archived_at == null && r.deleted_at == null;
      });
    } catch { return null; }
  }
  function newBesideFromSidebar(from) {
    const askedAt = askNow();
    const what = `new chat from ${from}`, say = (m) => log(`${what}: ${m}`), focused = () => state.panes.length ? focusedPane() : null;
    if (sideCovered(what) || joins(newKind(focused() && paneHash(focused())), what)) return;
    const src = focused();
    if (sideSkip(askedAt, what, src)) return;
    let hash = paneHash(src);
    const kind = newKind(hash);
    if (/^#\/draft\//.test(hash)) {
      const real = (h) => isChatRoute(h) && !/^#\/draft\//.test(h);
      const from = state.projectByHash[hash], known = from && state.threadByProject[from.key];
      hash = (real(known) && known)
        || state.panes.map((q) => hashOf(q.view.webContents)).find(real) || null;
    }
    if (!hash || !isChatRoute(hash)) { refuse(askedAt, what, null, `no chat with a project to start from (${hash})`, "No chat in that project to start from"); return; }
    holdStart(askedAt, `a + in ${from}`, null, kind);
    withUsed(askedAt, (used) => {
      const s = Math.max(0, state.panes.indexOf(src));
      let p, wc, use;
      try {
        p = takePane(hash, null, used.size > 0);
        wc = p.view.webContents;
        use = p.use;
        pendingNow(p, askedAt);
        p.reveal(hash);
        splitAfter(s, hash, p);
      } catch (e) {
        say(`failed to open pane: ${e && e.message || e}`);
        holdFail("no pane opened", "Could not open a new pane for that chat");
        return;
      }
      const gone = () => wc.isDestroyed() || !state.panes.includes(p) || p.use !== use;
      (async () => {
        await loaded(p, gone);
        const want = await settledProject(wc, hash, gone);
        if (gone()) return;
        if (!want) {
          p.newChatPending = false;
          const shut = failedPane(p, hash);
          if (!shut && state.panes.includes(p)) p.reveal(hashOf(wc));
          say(`skipped, the chat's project was not found${shut ? "; pane closed" : ""}`);
          tell("Could not tell which project to start the chat in; nothing started");
          return;
        }
        const r = await clickNewThread(p, gone, want, 15000);
        if (gone()) return;
        p.newChatPending = false;
        p.reveal(hashOf(wc));
        if (!r) { const shut = failedPane(p, hash); say(`T3 did not open a blank chat; ${shut ? "pane closed" : "pane kept"}`); tell("T3 did not open a new chat"); return; }
        if (newChatAt(p, r.hash, askedAt, `new chat from ${from}`, r)) say(`beside ${s}: ${r.label}, ${r.hash}`);
        else { say(`T3 gave back a blank chat already open (${r.hash}); focused it, nothing new opened`); tell("That project's blank chat is already open; focused it"); }
      })().catch((e) => {
        if (gone()) { say(`stopped, its pane was closed or reused meanwhile: ${e && e.message || e}`); return; }
        p.newChatPending = false; let shut = false; try { shut = failedPane(p, hash); if (!shut && state.panes.includes(p)) p.reveal(hashOf(wc)); } catch {} say(`failed${shut ? "; pane closed" : ""}: ${e && e.stack || e}`); tell("Could not start the new chat");
      });
    });
  }
  function newInGroupBeside(ref, group, seed, title) {
    const askedAt = askNow();
    const say = (m) => log(group ? `new chat in group ${group.name}: ${m}` : `new chat from a project's +: ${m}`);
    const kind = `section ${group ? group.id : ""} ${ref.environmentId} ${ref.projectId}`, what = group ? `new chat in group ${group.name}` : "new chat from a project's +";
    if (!forkTree.newInGroupJs) { refuse(askedAt, what, null, "forktree.cjs is not loaded", "Could not start the new chat"); return; }
    if (sideCovered(what) || joins(kind, what)) return;
    const src = state.panes.length ? focusedPane() : null;
    if (sideSkip(askedAt, what, src)) return;
    if (seed && threadLive(seed) === false) { refuse(askedAt, what, null, `the chat to start from (${seed}) is archived or gone`, "Try again in a few seconds"); return; }
    const real = (h) => !!h && isChatRoute(h) && !/^#\/draft\//.test(h);
    const hash = seed ? routeFor(seed) : [hashOf(src.view.webContents), ...state.panes.map((q) => hashOf(q.view.webContents))].find(real) || null;
    if (!hash || !isChatRoute(hash) || /^#\/draft\//.test(hash)) { refuse(askedAt, what, null, `no chat to start from (${hash})`, seed ? "No chat in that project to start from" : "Open a sent chat first"); return; }
    holdStart(askedAt, "a section's +", null, kind);
    withUsed(askedAt, (used) => {
      const s = Math.max(0, state.panes.indexOf(src));
      let p, wc, use;
      try {
        p = takePane(hash, null, used.size > 0);
        wc = p.view.webContents;
        use = p.use;
        pendingNow(p, askedAt);
        p.reveal(hash);
        splitAfter(s, hash, p);
      } catch (e) {
        say(`failed to open pane: ${e && e.message || e}`);
        holdFail("no pane opened", "Could not open a new pane for that chat");
        return;
      }
      const gone = () => wc.isDestroyed() || !state.panes.includes(p) || p.use !== use;
      (async () => {
        await loaded(p, gone);
        for (let i = 0; i < 200 && hashOf(wc) !== hash; i++) { if (gone()) return; await sleep(50); }
        if (hashOf(wc) !== hash) {
          p.newChatPending = false;
          const shut = failedPane(p, hash); if (!shut && state.panes.includes(p)) p.reveal(hashOf(wc));
          say(`the chat to start from did not open in 10 s (${hashOf(wc)}); ${shut ? "pane closed" : "pane kept"}`); tell("Could not start the new chat");
          return;
        }
        let asked = false, refused = null;
        const req = { id: `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, deadline: Date.now() + 8000, expect: hash };
        while (!asked && !refused && Date.now() < req.deadline) {
          if (gone()) return;
          if (/^#\/draft\//.test(hashOf(wc))) { asked = true; break; }
          const res = await js(wc, forkTree.newInGroupJs(ref, group, req));
          if (res === "ok") asked = true;
          else if (res === "late" || res === "moved") refused = res;
          else await sleep(150);
        }
        if (refused) say(`the pane refused the request: ${refused === "late" ? "it came after its deadline" : "the pane shows another chat"}`);
        let r = null;
        if (asked) for (let i = 0; i < 160 && !r; i++) { if (gone()) return; const h = hashOf(wc); if (/^#\/draft\//.test(h)) r = { hash: h }; else await sleep(50); }
        if (gone()) return;
        p.newChatPending = false;
        p.reveal(hashOf(wc));
        if (!r) {
          const err = asked ? await js(wc, "window.__t3fNewErr || null") : null;
          const shut = failedPane(p, hash);
          say(`${asked ? "T3 did not open a blank chat" + (err ? ": " + err : "") : "T3's new-chat function was not found in the pane"}; ${shut ? "pane closed" : "pane kept"}`); tell("Could not start the new chat"); return;
        }
        const env = ref.environmentId.toLowerCase();
        const want = { group: group ? group.id : null, ...(ref.projectId === null ? { none: true, env } : { key: `${env}:${ref.projectId}` }) };
        if (newChatAt(p, r.hash, askedAt, "new chat in group", want)) say(`beside ${s}: ${title || ref.projectId}, ${r.hash}`);
        else { say(`its blank chat is already open (${r.hash}); focused it`); tell("That blank chat is already open; focused it"); }
      })().catch((e) => {
        if (gone()) { say(`stopped, its pane was closed or reused meanwhile: ${e && e.message || e}`); return; }
        p.newChatPending = false; let shut = false; try { shut = failedPane(p, hash); if (!shut && state.panes.includes(p)) p.reveal(hashOf(wc)); } catch {} say(`failed${shut ? "; pane closed" : ""}: ${e && e.stack || e}`); tell("Could not start the new chat");
      });
    });
  }
  function slowNewChat(at, source, hash, from, ask, used) {
    const { p, s } = paneForNew(at, source, hash, ask, used), wc = p.view.webContents, use = p.use;
    const gone = () => wc.isDestroyed() || !state.panes.includes(p) || p.use !== use;
    loaded(p, gone).then(() => from || settledProject(wc, hash, gone)).then((want) => {
      if (want || gone()) return want ? clickNewThread(p, gone, want, 15000) : null;
      return { noProject: true };
    }).then((r) => {
      if (gone()) return;
      p.newChatPending = false;
      p.reveal(hashOf(wc));
      if (!r || r.noProject) { const shut = failedPane(p, hash); log(`new chat beside: ${r ? "the chat's project was not found, nothing clicked" : "T3 did not open a blank chat"}; ${shut ? "pane closed" : "pane kept"}`); tell("T3 did not open a new chat"); return; }
      log(newChatAt(p, r.hash, ask, "new chat beside", r) ? `new chat beside ${s}: ${r.label}` : "new chat beside: blank chat already open, focused it");
    }).catch((e) => {
      if (gone()) { log(`new chat beside stopped, its pane was closed or reused meanwhile: ${e && e.message || e}`); return; }
      p.newChatPending = false; let shut = false; try { shut = failedPane(p, hash); if (!shut && state.panes.includes(p)) p.reveal(hashOf(wc)); } catch {} log(`new chat beside failed${shut ? "; pane closed" : ""}: ${e && e.stack || e}`);
    });
  }

  return { watchdog, newChatBeside, readNewChatKey, startNoProject, newNoProjectFromSidebar, threadLive, newBesideFromSidebar,
    newInGroupBeside };
};
