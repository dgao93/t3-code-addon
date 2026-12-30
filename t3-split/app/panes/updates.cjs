"use strict";
const t3db = require("../../t3db.cjs");
const composer = require("../../composer.cjs");
const scheduled = require("../../scheduled.cjs");

module.exports = (core) => {
  const { state, GEN, log, alive, call, hashOf, forkNotice, savedIdentity } = core;

  let composerSequence = 0;
  let environmentLost = false;
  function refreshComposer(wc, limits) {
    if (core.disposed || !alive(wc)) return;
    const route = hashOf(wc).split("?",1)[0].replace(/\/+$/, "");
    const ref = savedIdentity(route);
    const own = ref && t3db.localEnv();
    if (ref && !own !== environmentLost) {
      environmentLost = !own;
      log(own ? "this machine's T3 ID is read again" : "PROBLEM: this machine's T3 ID could not be read, so the context box, Clear and Update README are off; tried again every second");
    }
    const threadId = own && ref.env === own ? ref.id : null;
    const context = composer.readContext(threadId), notes = composer.readNotes(threadId);
    const unread = !!ref && !own;
    const snapshot = { route, generation:GEN, sequence:++composerSequence, sampledAt:Date.now(),
      context, notes, limits, running: unread ? null : composer.isRunning(threadId), background: unread ? null : composer.hasBackgroundWork(threadId), signature: JSON.stringify(context) };
    call(wc, `window.__t3split.updateComposer && window.__t3split.updateComposer(${JSON.stringify(snapshot)})`);
  }
  function refreshAllComposers() {
    if (!state.win || state.win.isDestroyed()) return;
    const limits = composer.readLimits();
    refreshComposer(state.win.webContents, limits);
    for (const p of state.panes) refreshComposer(p.view.webContents, limits);
    for (const r of state.popouts) refreshComposer(r.pane.view.webContents, limits);
  }

  const NOTES_NAME = { clear: "Clear", update: "Update README" };
  const NOTES_HOLD_MS = 180000;
  const notesSent = (globalThis.__t3splitNotesSent = globalThis.__t3splitNotesSent || new Map());
  let notesClick = 0;
  function notesSend(wc, msg) {
    if (!NOTES_NAME[msg.kind] || typeof msg.run !== "string" || typeof msg.route !== "string") return;
    const route = hashOf(wc).split("?",1)[0].replace(/\/+$/, ""), ref = route === msg.route ? savedIdentity(route) : null;
    const now = ref && ref.env === t3db.localEnv() ? composer.readNotes(ref.id) : null;
    for (const [k, held] of notesSent) if (!(Date.now() - held.at <= NOTES_HOLD_MS)) notesSent.delete(k);
    const key = ref ? `${ref.env}|${ref.id}|${msg.run}` : "", again = notesSent.has(key), token = `${GEN}-${++notesClick}`;
    const ok = !again && !!now && now.run === msg.run && now.ready === (msg.kind === "clear");
    if (ok) notesSent.set(key, { at: Date.now(), token });
    else log(`${NOTES_NAME[msg.kind]} button: ${again ? "already used for this reply" : "the chat had changed"}; nothing sent`);
    const ask = { kind: msg.kind, run: msg.run, route: msg.route, ok, mode: now && now.mode, interaction: now && now.interaction, token, why: ok ? "" : again ? "This was tried less than 3 minutes ago. Look at the chat, then try again" : "This chat has moved on since its last reply" };
    call(wc, `window.__t3split.notesGo && window.__t3split.notesGo(${JSON.stringify(ask)})`);
  }
  function confirmFresh(from, msg, wait) {
    setTimeout(() => {
      const ref = core.disposed ? null : savedIdentity(msg.route);
      if (!ref || ref.env !== t3db.localEnv()) return;
      const fresh = composer.startedFresh(ref.id, String(msg.message));
      if (fresh === null && wait < 20000) return confirmFresh(from, msg, 20000);
      if (fresh === null) log("Clear button: could not confirm that the chat was cleared; the reply had not started after 25 s, or T3 renamed userMessageId");
      if (fresh === false) {
        log("PROBLEM: Clear button: T3 ran the message without clearing the chat");
        forkNotice("Clear: T3 answered in the old chat. Type /clear yourself.", from);
      }
    }, wait);
  }
  function notesResult(from, msg) {
    if (!NOTES_NAME[msg.kind]) return;
    if (!msg.ok && !msg.tried && msg.token) for (const [k, held] of notesSent) if (held.token === msg.token) notesSent.delete(k);
    if (msg.ok && msg.kind === "clear") confirmFresh(from, msg, 5000);
    log(`${NOTES_NAME[msg.kind]} button: ${msg.ok ? "sent" : `not sent: ${String(msg.why).slice(0, 120)}`}`);
    if (!msg.ok) forkNotice(`${NOTES_NAME[msg.kind]}: ${String(msg.why || "not sent").slice(0, 160)}.`, from);
  }
  function refreshScheduled() {
    if (!state.win || state.win.isDestroyed()) return;
    let list;
    try { list = scheduled.read(); } catch (e) {
      if (!state.schedErr) log(`scheduled list not read: ${e}`);
      state.schedErr = (Number(state.schedErr) || 0) + 1;
      scheduled.close();
      if (state.schedErr >= 3 && state.schedSig !== "unread") {
        state.schedSig = "unread";
        call(state.win.webContents, "window.__t3split.updateScheduled && window.__t3split.updateScheduled(null)");
      }
      return;
    }
    state.schedErr = 0;
    const sig = JSON.stringify(list);
    if (sig === state.schedSig) return;
    state.schedSig = sig;
    call(state.win.webContents, `window.__t3split.updateScheduled && window.__t3split.updateScheduled(${sig})`);
  }

  return { refreshComposer, refreshAllComposers, notesSend, notesResult, refreshScheduled };
};
