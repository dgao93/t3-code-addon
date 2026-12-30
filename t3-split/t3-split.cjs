
"use strict";
const path = require("path");
const fs = require("fs");
const electron = require("electron");
const { app } = electron;

const DIR = __dirname;
const LOADER_VERSION = "2026-12-28 no build channel";
globalThis.__t3SplitLoaderVersion = LOADER_VERSION;
const CORE = path.join(DIR, "split-core.cjs"), CHECK = path.join(DIR, "app", "manifest.cjs");
const INSTALLED = path.join(DIR, "installed.json");
const LOG = path.join(DIR, "split.log");
const LOG_MAX = 256 * 1024;
const roll = (file, old) => { try { if (fs.statSync(file).size > LOG_MAX) fs.renameSync(file, path.join(DIR, old)); } catch {} };
roll(LOG, "split.old.log");
const log = (msg) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${msg}\n`); } catch {} };
log(`loader starting from ${app.getAppPath()}, T3 ${app.getVersion()}`);

const LAUNCH_LOG = path.join(DIR, "launch.log");
const launchLine = (o) => { try { fs.appendFileSync(LAUNCH_LOG, JSON.stringify(o) + "\n"); return true; } catch (e) { log(`launch.log not written: ${e && e.message || e}`); return false; } };
try {
  roll(LAUNCH_LOG, "launch.old.log");
  let archive = null;
  try { const st = require("original-fs").statSync(app.getAppPath(), { bigint: true }); archive = `${st.mtimeNs}/${st.size}`; } catch {}
  launchLine({ pid: process.pid, at: new Date().toISOString(), archive, loader: LOADER_VERSION, provisional: true });
} catch {}
let lockAnswer = "not asked", lockAnswered;
const lockKnown = new Promise((done) => { lockAnswered = done; });
try {
  const ask = app.requestSingleInstanceLock.bind(app);
  app.requestSingleInstanceLock = (...args) => {
    const got = ask(...args);
    if (lockAnswer !== "held") {
      lockAnswer = got ? "held" : "refused";
      if (!got) { launchLine({ pid: process.pid, at: new Date().toISOString(), lock: "refused", secondary: true }); stopAddOn(); }
      lockAnswered();
    }
    return got;
  };
} catch (e) { log(`one-instance lock not watched: ${e && e.message || e}`); }
let quitNoted = false, willQuit = false;
const noteQuit = (how) => {
  if (quitNoted) return;
  quitNoted = true;
  launchLine({ pid: process.pid, at: new Date().toISOString(), quit: true, how, lock: lockAnswer, willQuit, secondary: lockAnswer === "refused" });
};
try { app.on("will-quit", () => {
  if (willQuit) return;
  willQuit = true;
  launchLine({ pid: process.pid, at: new Date().toISOString(), willQuit: true, lock: lockAnswer, secondary: lockAnswer === "refused" });
}); } catch {}
try { process.on("exit", (code) => { if (code === 0) noteQuit("exit 0"); }); } catch {}

let core = null;
const isAppUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "t3code:" && u.hostname === "app" && !u.port && !u.username && !u.password;
  } catch { return false; }
};
const isAppFrame = (f) => !!f && !f.parent && isAppUrl(f.url);
let ownRefused = false;
const appSeen = new Set();
const watched = new Set();
const watchMain = (wc) => {
  if (!wc || watched.has(wc.id)) return;
  watched.add(wc.id);
  const id = wc.id;
  const off = () => {
    try { wc.removeListener("did-navigate", onNav); wc.removeListener("did-finish-load", onFinish); wc.removeListener("did-fail-load", onFail); } catch {}
  };
  const done = () => { appSeen.add(id); off(); };
  const onNav = (_e, url) => { if (isAppUrl(url)) done(); };
  const onFinish = () => { try { if (isAppUrl(wc.getURL())) done(); } catch {} };
  const onFail = (_e, _code, _desc, _url, isMainFrame) => { if (isMainFrame !== false) done(); };
  try { wc.on("did-navigate", onNav); wc.on("did-finish-load", onFinish); wc.on("did-fail-load", onFail); } catch {}
};
const firstLoadBlank = (event) => {
  const f = event && event.senderFrame, wc = event && event.sender;
  if (!f || f.parent || !wc) return false;
  watchMain(wc);
  if (appSeen.has(wc.id)) return false;
  if (f.url !== "" && f.url !== "about:blank") return false;
  try { return wc.isLoadingMainFrame() === true; } catch { return false; }
};
globalThis.__t3SplitTrusted = (event, own) => {
  try {
    if (own === true) {
      if (isAppFrame(event && event.senderFrame)) { appSeen.add(event.sender.id); return true; }
      if (firstLoadBlank(event)) { log("main window message allowed during its first load (address not yet set)"); return true; }
      if (!ownRefused) { ownRefused = true; log(`main window message refused: its page is not T3's own (${String(event && event.senderFrame && event.senderFrame.url).slice(0, 80)})`); }
      return false;
    }
    return core?.trusted?.(event) === true;
  } catch { return false; }
};

const forget = (path) => {
  let file = path; try { file = require.resolve(path); } catch {}
  delete require.cache[file];
  for (let i = module.children.length - 1; i >= 0; i--) if (module.children[i].filename === file) module.children.splice(i, 1);
};
let checkedSet = null;
const filesProblem = () => {
  checkedSet = null;
  try { forget(CHECK); const list = require(CHECK), bad = list.problem(); checkedSet = list.looked?.() ?? null; return bad; } catch (e) { return `app/manifest.cjs does not run (${String(e && e.message || e).split("\n")[0]})`; }
};
const lastInstall = () => {
  let why = "";
  for (let i = 0; i < 5; i++) {
    try { const r = JSON.parse(fs.readFileSync(INSTALLED, "utf8")); return { open: r.done === false && "an install of the add-on's files was not finished", id: `${r.set} ${r.at} ${r.done}` }; }
    catch (e) { if (e.code === "ENOENT") return { open: false, id: "" }; why = e && e.message || e; }
  }
  return { open: `installed.json cannot be read (${why})`, id: "" };
};
let told = false;
function plain(why) {
  if (told) return;
  told = true;
  launchLine({ pid: process.pid, at: new Date().toISOString(), refused: String(why).slice(0, 300) });
  try {
    electron.dialog.showMessageBox({ type: "warning", title: "T3 add-on", buttons: ["OK"], message: "The T3 add-on did not start",
      detail: "T3 itself works, and your chats are fine. Only the split view, the sidebar sections and the usage bar are missing.\n\nClose T3, wait two minutes and open it again. If you see this a third time, open \"Set up T3 add-on\" again, in the folder the add-on came in. It puts right what is missing." }).catch(() => {});
  } catch (e) { log(`the notice could not be shown: ${e && e.message || e}`); }
}
function loadCore() {
  const from = lastInstall(), bad = from.open || filesProblem();
  if (bad) { log(`PROBLEM: ${bad}. ${core ? "The add-on already running stays" : "The add-on is not started; T3 runs without it"}. After a change by hand, run: node app/build.cjs`); if (!core) plain(bad); return; }
  try { core?.dispose?.(); } catch (e) { log(`core dispose failed: ${e && e.stack || e}`); }
  core = null;
  try {
    forget(CORE);
    const next = require(CORE);
    if (lastInstall().id !== from.id) throw Error("an install changed its files while they were read");
    core = next;
    core.start({ log, electron, loaderVersion: LOADER_VERSION, set: checkedSet });
    log("core loaded");
    launchLine({ pid: process.pid, at: new Date().toISOString(), loaded: true });
  } catch (e) {
    core = null;
    log(`PROBLEM: the add-on did not start; T3 runs without it: ${e && e.stack || e}`);
    plain(e && e.message || e);
  }
}

const timers = {};
const debounce = (key, fn) => { clearTimeout(timers[key]); timers[key] = setTimeout(fn, 250); };

const RELOAD = path.join(DIR, "reload.now");
const stamp = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
let reloadSeen = stamp(RELOAD);

let watcher = null;
function stopAddOn() {
  if (watcher) { try { watcher.close(); } catch {} watcher = null; }
  if (core) { try { core.dispose(); } catch (e) { log(`core dispose failed: ${e && e.stack || e}`); } core = null; }
}
app.whenReady().then(() => Promise.race([lockKnown, new Promise((done) => setTimeout(done, 5000))])).then(() => {
  if (lockAnswer === "refused") { log("another T3 is already open; the add-on is not loaded in this copy"); return; }
  loadCore();
  try {
    watcher = fs.watch(DIR, (_type, name) => {
      if (name === "reload.now") debounce("core", () => {
        const t = stamp(RELOAD);
        if (!t || t === reloadSeen) return;
        reloadSeen = t;
        log("reload asked for by reload.now");
        loadCore();
      });
    });
    watcher.on("error", (e) => log(`PROBLEM: the folder watch failed; reload.now does nothing until T3 restarts: ${e && e.message || e}`));
  } catch (e) { log(`watch failed: ${e}`); }
});
