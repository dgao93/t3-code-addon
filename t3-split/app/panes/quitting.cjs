"use strict";
const paths = require("../paths.cjs");
const { isOn } = require("../settings.cjs");

module.exports = (core) => {
  const { state, GEN, log, js, flushPanes, savePanesSoon, holdGuard, holdFail, saveCardsNow, reopenPopouts } = core;

  const STAYED_MS = 10000;
  function leaving(why) {
    holdFail(why, "T3 is closing");
    if (state.hold) state.hold.pick = null;
    saveCardsNow();
    flushPanes();
    globalThis.__t3splitQuitting = true;
    clearTimeout(state.stayTimer);
    state.stayTimer = setTimeout(stayed, STAYED_MS);
  }
  function stayed() {
    if (core.disposed || !globalThis.__t3splitQuitting || !state.win || state.win.isDestroyed()) return;
    globalThis.__t3splitQuitting = false;
    log("T3 did not quit; saves go on");
    const shut = state.popouts.filter((r) => r.gone);
    state.popouts = state.popouts.filter((r) => !r.gone);
    if (shut.length) { state.pendingPopouts = shut.map((r) => r.quitSave).filter(Boolean).map((x) => ({ ...x, live: true })).concat(state.pendingPopouts || []); reopenPopouts(); }
    savePanesSoon();
  }
  function onWindowClose(event, w) {
    flushPanes();
    if (globalThis.__t3splitQuitting) return;
    if (!isOn("closeMinimizes")) { leaving("the window's X"); log("window close: closing, as set"); return; }
    event.preventDefault();
    holdGuard();
    try { w.minimize(); } catch {}
    log("window close: minimized instead");
  }
  const PARTS = ["typing box", "Scheduled", "sidebar", "remove box"], ANSWER_MS = 20000, answers = {};
  let firstAt = null, body = "";
  function partAnswered(name, how) {
    if (state.startedNoted) return;
    answers[name] = how === true || String(how).slice(0, 200);
    if (firstAt && PARTS.every((n) => n in answers)) allAnswered();
  }
  function noteStarted(wc, box) {
    if (state.startedNoted) return;
    if (!firstAt) { firstAt = new Date().toISOString(); state.answerTimer = setTimeout(allAnswered, ANSWER_MS); }
    partAnswered("remove box", box);
    if (!state.startedNoted) writeStarted();
    js(wc, "window.__t3split.failed || null", ANSWER_MS, "late").then((failed) => {
      if (failed !== "late" && !core.disposed) for (const n of ["typing box", "Scheduled"]) partAnswered(n, (failed && failed[n]) ?? true);
    });
  }
  function allAnswered() {
    clearTimeout(state.answerTimer);
    state.startedNoted = true;
    for (const n of PARTS) if (!(n in answers)) { answers[n] = `no answer in ${ANSWER_MS / 1000} s`; log(`PROBLEM: the ${n} part of T3's main page: ${answers[n]}`); }
    writeStarted();
  }
  function writeStarted() {
    clearTimeout(state.startedTimer);
    const parts = Object.fromEntries(PARTS.filter((n) => n in answers).map((n) => [n, answers[n]])), waiting = PARTS.filter((n) => !(n in answers)), bad = Object.keys(parts).filter((n) => parts[n] !== true);
    const fs = require("fs"), file = paths.STARTED, tmp = `${file}.${process.pid}.tmp`;
    const loader = globalThis.__t3SplitLoaderVersion != null ? String(globalThis.__t3SplitLoaderVersion) : null;
    let archive = null, archiveError;
    try { const st = require("original-fs").statSync(core.E.app.getAppPath(), { bigint: true }); archive = `${st.mtimeNs}/${st.size}`; } catch (e) { archiveError = String(e && e.message || e).slice(0, 200); }
    const text = JSON.stringify({ pid: process.pid, at: firstAt, archive, archiveError, loader, set: core.ctx?.set ?? null, t3: core.E && core.E.app ? core.E.app.getVersion() : null, gen: GEN, guard: parts["remove box"] === true, parts, waiting: waiting.length ? waiting : undefined }, null, 1);
    if (text === body) return;
    body = text;
    const win = state.win;
    let tries = 0;
    const attempt = () => {
      state.startedTimer = null;
      if (core.disposed || globalThis.__t3splitGen !== GEN || !win || win.isDestroyed() || state.win !== win) return;
      tries++;
      try {
        fs.writeFileSync(tmp, text);
        fs.renameSync(tmp, file);
        log(`started.json written (T3 process ${process.pid}${tries > 1 ? `, try ${tries}` : ""}${bad.length ? `, without: ${bad.join(", ")}` : ""}${waiting.length ? `, waiting for: ${waiting.join(", ")}` : ""})`);
      } catch (e) {
        try { fs.unlinkSync(tmp); } catch {}
        if (tries < 5) { log(`started.json not written (try ${tries} of 5): ${e && e.message || e}; tried again in 500 ms`); state.startedTimer = setTimeout(attempt, 500); }
        else { state.startedNoted = false; body = ""; log(`PROBLEM: started.json not written after 5 tries: ${e && e.message || e}`); }
      }
    };
    attempt();
  }
  function quitForReal() {
    leaving("Ctrl+Q");
    log("Ctrl+Q: quitting T3");
    core.E.app.quit();
  }

  return { leaving, onWindowClose, partAnswered, noteStarted, quitForReal };
};
