
"use strict";
const paths = require("./app/paths.cjs"), page = require("./app/pagebundle.cjs");
const { isOn } = require("./app/settings.cjs");
const t3db = require("./t3db.cjs");

const TOKEN = `ft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const { readForks, archiveSnapshot, readProjectHistory, readWorkers, readQueue, readHome, readRuns } = require("./app/sidebar/chats.cjs");
const { readHidden, readStrays, readRunOnly, readNests, lists } = require("./app/sidebar/headings.cjs");
let ctx = null, timer = null, sig = null, failed = false, runSig = null, runsFailed = false, homeFailed = false;
const log = (m) => ctx && ctx.log(`fork lines: ${m}`);

let queueFailed = false, hideSig = null;
const sentQueues = new WeakMap();
function answerArchive(wc,message) {
  let request, data = null;
  try { request = JSON.parse(message); } catch { return; }
  if (!ctx || request?.token !== TOKEN || typeof request.key !== "string" ||
      request.key.length > 96 || wc !== mainWc()) return;
  try { data = archiveSnapshot(request); } catch { closeDb(); }
  const args = JSON.stringify([request.key,data]);
  wc.executeJavaScript(`(() => { const tree = window.__t3forkTree; if (tree?.token === ${JSON.stringify(TOKEN)}) tree.archiveReply(...${args}); })()`).catch(()=>{});
}
const sentHistory = new WeakMap();
let historyAsk = 0;
let historyFailed = false;
function closeDb() { t3db.close(); }

const mainWc = () => { const w = ctx && ctx.state && ctx.state.win; return w && !w.isDestroyed() && w.webContents && !w.webContents.isDestroyed() ? w.webContents : null; };

exports.css = require("./app/sidebar/styles.cjs");
const SHUT_FILE = paths.FOLDED;
let shutFailed = false;
let gen = 0;
let shutSaved = (() => { try { const j = JSON.parse(require("fs").readFileSync(SHUT_FILE, "utf8")); return Array.isArray(j.shut) ? j.shut.filter((x) => typeof x === "string") : []; } catch { return []; } })();
function saveShut(list) {
  if (!Array.isArray(list)) return;
  list = list.filter((x) => typeof x === "string").sort();
  if (JSON.stringify(list) === JSON.stringify(shutSaved)) return;
  try {
    const fs = require("fs"), tmp = SHUT_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({ shut: list }, null, 1));
    fs.renameSync(tmp, SHUT_FILE);
    shutSaved = list;
    log(`folded parents saved: ${list.length}${shutFailed ? " (after a failed try)" : ""}`); shutFailed = false;
  } catch (e) { if (!shutFailed) log(`folded parents not saved: ${e && e.message || e}; tried again every 5 s`); shutFailed = true; }
}
exports.newInGroupJs = (ref, group, req) => `(() => {
  const id = ${JSON.stringify(String(req.id))}, seen = window.__t3fNewReq || (window.__t3fNewReq = new Map()), now = Date.now();
  for (const [k, v] of seen) if (now - v.at > 120000) seen.delete(k);
  if (seen.has(id)) return seen.get(id).state;
  const answer = (state) => { seen.set(id, { state, at: now }); return state; };
  if (now > ${Number(req.deadline)}) return answer("late");
  if (location.hash !== ${JSON.stringify(String(req.expect))}) return answer("moved");
  const standalone = ${ref.projectId === null}, ref = ${JSON.stringify(ref)}, group = ${JSON.stringify(group)};
  const valid = () => location.hash === ${JSON.stringify(String(req.expect))} && Date.now() < ${Number(req.deadline)};
  const fn = (${page.part("t3")}).newThread(standalone);
  if (!fn) return "none";
  window.__t3fNewErr = null;
  Promise.resolve().then(() => standalone ? fn(ref, { group }, valid) : group ? fn(ref, { group }) : fn(ref))
    .then(result => { if (!standalone && result?.draftId) window.__t3split?.noteSectionDraft?.(result.draftId, group, ref); })
    .catch((e) => { window.__t3fNewErr = String(e && e.message || e).slice(0, 200); });
  return answer("ok");
})()`;
const heard = new Set();
const isOurUrl = (url) => {
  try { const u = new URL(String(url || "")); return u.protocol === "t3code:" && u.hostname === "app" && !u.port && !u.username && !u.password; } catch { return false; }
};
let frameWarned = false, soonTimer = null, lateTimer = null;
function onConsole(e, level, message) {
  const m = typeof message === "string" ? message : (e && typeof e.message === "string" ? e.message : "");
  if (!m.startsWith("__t3f-")) return;
  const wc = mainWc(), frame = e && e.frame;
  if (!wc || !frame || frame.parent || frame !== wc.mainFrame || !isOurUrl(frame.url)) {
    if (!frameWarned) { frameWarned = true; log(`page report from a frame other than T3's own main page ignored (${frame === undefined ? "no frame named" : String(frame && frame.url).slice(0, 80)})`); }
    return;
  }
  if (m.startsWith("__t3f-log ")) { log(m.slice(10, 300)); return; }
  if (m.startsWith("__t3f-archive ")) { answerArchive(wc,m.slice("__t3f-archive ".length)); return; }
  if (m === "__t3f-refresh-history") { sentHistory.delete(wc); historyAsk++; }
  if (m === "__t3f-refresh" || m === "__t3f-refresh-history") {
    if (!soonTimer) soonTimer = setTimeout(() => { soonTimer = null; if (ctx) try { push(); } catch {} }, 400) || null;
    clearTimeout(lateTimer);
    lateTimer = setTimeout(() => { if (ctx) try { push(); } catch {} }, 1500);
    return;
  }
  if (!m.startsWith("__t3f-shut ")) return;
  try { saveShut(JSON.parse(m.slice(11))); } catch {}
}
const gone = new Map();
function listen(wc) {
  if (heard.has(wc)) return;
  heard.add(wc);
  wc.on("console-message", onConsole);
  const g = () => { heard.delete(wc); gone.delete(wc); };
  gone.set(wc, g);
  wc.once("destroyed", g);
}

let workerReadFailed = false, lastWorkers = [];
let mountTries = 0, mountAfter = 0, mountWhy = "";
function mountFailed(why) {
  mountTries++;
  if (mountTries >= 3) mountAfter = Date.now() + 60000;
  if (why !== mountWhy) log(`PROBLEM: the sidebar did not start: ${why}`);
  mountWhy = why;
  if (mountTries >= 3) ctx?.answered?.(why);
}
function mountWorked() {
  if (mountTries) log(`the sidebar started after ${mountTries} failed ${mountTries === 1 ? "try" : "tries"}`);
  mountTries = 0; mountAfter = 0; mountWhy = "";
  ctx?.answered?.(true);
}
function push(wc) {
  wc = wc || mainWc();
  if (!wc) return;
  listen(wc);
  let forks = null;
  let home = null;
  let runs = null;
  try {
    forks = readForks();
    try { home = readHome(); if (homeFailed) { homeFailed = false; log("home sections read again"); } } catch (e) { closeDb(); if (!homeFailed) log(`home sections not read: ${e && e.message || e}`); homeFailed = true; }
    try { runs = readRuns(); if (runsFailed) { runsFailed = false; log("scheduled runs read again"); } } catch (e) { closeDb(); if (!runsFailed) log(`scheduled runs not read: ${e && e.message || e}`); runsFailed = true; }
    if (failed) { failed = false; log("T3's database read again"); }
  }
  catch (e) { if (!failed) log(`T3's database not read: ${e && e.message || e}`); failed = true; closeDb(); forks = null; }
  let snapshot = null;
  try { snapshot = readQueue(); } catch (error) {
    closeDb();
    if (!queueFailed) log("sidebar queue unavailable: " + error);
  }
  queueFailed = !snapshot;
  let workers = "undefined";
  try {
    lastWorkers = readWorkers(); workers = JSON.stringify(lastWorkers);
    if (workerReadFailed) log("Active child sessions read again");
    workerReadFailed = false;
  }
  catch (error) {
    closeDb();
    if (!workerReadFailed) log("Active child sessions unavailable: " + error);
    workerReadFailed = true;
  }
  const quiet = new Set(forks && snapshot && isOn("hideIdleForks") ? snapshot.filter((row) => forks[row.id] && !row.open).map((row) => row.id) : []);
  for (let id of [...lastWorkers.flatMap((w) => [w.id, w.parent]), ...(snapshot || []).filter((row) => row.open).map((row) => row.id)])
    for (const seen = new Set(); id && !seen.has(id); id = (forks || {})[id]) { seen.add(id); quiet.delete(id); }
  const hidden = readHidden(log).map((x) => Object.assign({}, x));
  if (runs) { try { for (const a of readRunOnly(runs, quiet)) if (!hidden.some((x) => x.id === a.id)) hidden.push(a); } catch (e) { closeDb(); log(`scheduled-only projects not read: ${e && e.message || e}`); } }
  if (runs) { try { const st = readStrays(hidden.filter((x) => !x.auto), runs, quiet); for (const x of hidden) { if (x.id ? st.has(x.id) : (x.ids || []).some((i) => st.has(i))) x.stray = true; delete x.ids; } } catch (e) { closeDb(); log(`stray chats not read: ${e && e.message || e}`); } }
  if (!lists.underList.length) lists.nests = [];
  if (lists.underList.length) { try { readNests(); } catch (e) { closeDb(); log(`folders shown under a heading not read: ${e && e.message || e}`); } }
  hidden.push(...lists.nests);
  let history = null;
  try { history = readProjectHistory(); historyFailed = false; }
  catch (error) {
    closeDb();
    if (!historyFailed) log("project history unavailable: " + error);
    historyFailed = true;
  }
  const historyJSON = history ? JSON.stringify(history) : sentHistory.get(wc) || "null";
  const historyDelta = sentHistory.get(wc) === historyJSON ? "undefined" : historyJSON;
  const qs = JSON.stringify(snapshot);
  const delta = sentQueues.get(wc) === qs ? "undefined" : qs;
  const s = JSON.stringify(forks), hs = JSON.stringify(home), rs = JSON.stringify(runs), ps = JSON.stringify(hidden), here = JSON.stringify(t3db.localEnv());
  const tok = JSON.stringify(TOKEN);
  const upd = `(() => { const f = ${s}, h = ${hs}, r = ${rs}, p = ${ps}; if (!window.__t3forkTree || window.__t3forkTree.token !== ${tok}) return "__mount__"; return window.__t3forkTree.update(f, h, r, p, ${delta}, ${historyDelta}, ${workers}, ${here}); })()`;
  const mnt = () => page.script("sidebar", `const f = ${s}, h = ${hs}, r = ${rs}, p = ${ps}; if (window.__t3forkTree && window.__t3forkTree.token === ${tok}) return window.__t3forkTree.update(f, h, r, p, ${qs}, ${historyJSON}, ${workers}, ${here});
    const steps = [];
    try { use("sidebar")(${tok}, f, ${JSON.stringify(shutSaved)}, h, r, p, use("t3").newThread, ${qs}, ${historyJSON}, ${workers}, ${here}, (fn) => steps.push(fn)); return "__mounted__"; }
    catch (e) { while (steps.length) steps.pop()(); return { failed: String(e && e.message || e).slice(0, 200) }; }`);
  const myGen = gen, myAsk = historyAsk;
  const start = () => wc.executeJavaScript(mnt()).then((res) => {
    if (res && res.failed) { mountFailed(res.failed); return "__none__"; }
    if (res === "__mounted__") { mountWorked(); return null; }
    return res;
  });
  wc.executeJavaScript(upd).then((res) => res === "__mount__" ? (myGen === gen && ctx && Date.now() >= mountAfter ? start() : "__none__") : res).then((shutNow) => {
    if (shutNow === "__none__") return;
    if (myGen === gen && ctx) { sentQueues.set(wc, qs); if (myAsk === historyAsk) sentHistory.set(wc, historyJSON); }
    if (forks && s !== sig) { sig = s; log(`${Object.keys(forks).length} fork(s) known`); }
    if (runs && rs !== runSig) { runSig = rs; log(`${runs.length} scheduled run(s) hidden from project folders`); }
    if (ps !== hideSig) { hideSig = ps; log(`project headings hidden: ${hidden.map((x) => (x.name || x.id) + (x.auto ? " (scheduled only)" : "")).join(", ") || "none"}`); }
    if (shutNow && myGen === gen) saveShut(shutNow);
  }).catch((e) => log(`page not updated: ${e && e.message || e}`));
}
exports.push = push;
exports.start = (c) => {
  ctx = c;
  clearInterval(timer);
  timer = setInterval(() => { try { push(); } catch (e) { log(`failed: ${e && e.message || e}`); } }, 5000);
  log("on: T3's own sidebar, the add-on's group panel is off");
};
exports.stop = () => {
  gen++;
  clearInterval(timer); timer = null;
  clearTimeout(soonTimer); soonTimer = null; clearTimeout(lateTimer);
  const wc = mainWc();
  if (wc) wc.executeJavaScript(`window.__t3forkTree && window.__t3forkTree.token === ${JSON.stringify(TOKEN)} && window.__t3forkTree.stop()`).catch(() => {});
  for (const w of heard) { try { w.removeListener("console-message", onConsole); const g = gone.get(w); if (g) w.removeListener("destroyed", g); } catch {} }
  heard.clear(); gone.clear();
  closeDb(); ctx = null; sig = null; runSig = null;
};
