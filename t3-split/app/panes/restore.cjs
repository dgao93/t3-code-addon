"use strict";
const paths = require("../paths.cjs");
const t3db = require("../../t3db.cjs");

module.exports = (core) => {
  const { state, GEN, log, alive, js, toast, hashOf, isChatRoute, isFullPage, recentRoute, sameChat, setHidden, popoutShowing,
    popSaved } = core;
  const { threadLive, makePane, takePane, warmSpares, paneShowing, holderOf, paneHash, goPage, focusWhenShown, inSideBox, layout,
    noteMainChat } = core.later;

  const PANES_FILE = paths.PANES;
  function singleChatToSave(popouts) {
    if (state.panes.length) return null;
    const route = recentRoute(state.mainLastChat || hashOf(state.win.webContents));
    if (!route || popouts.some(p => recentRoute(p.hash) === route)) return null;
    const pending = state.recentNavigation;
    if (pending && pending.source === route && pending.until > Date.now() &&
        !popouts.some(p => recentRoute(p.hash) === pending.target)) return recentRoute(pending.target) || route;
    return route;
  }
  function layoutRecord() {
    const keep = state.panes.filter((p) => !p.newChatPending), wait = state.keptWaiting;
    if (wait && !keep.length) return wait;
    const rows = keep.map((p) => ({ hash: savedPaneRoute(p), weight: p.weight || 1, focused: p === state.focused }));
    const main = state.lost.length && !keep.length && state.win && !state.win.isDestroyed() ? singleChatToSave(savedPopouts()) : null;
    if (main) rows.push({ hash: main, weight: 1, focused: true });
    state.lost = state.lost.filter((x) => !rows.some((r) => sameChat(r.hash, x.hash)) && !popoutShowing(x.hash));
    for (const x of state.lost.slice().reverse()) rows.splice(Math.min(x.at, rows.length), 0, { hash: x.hash, weight: 1, focused: false });
    const hashes = rows.map((r) => r.hash), more = wait ? wait.hashes.concat(wait.later) : [];
    return { hashes, weights: rows.map((r) => r.weight), focused: rows.findIndex((r) => r.focused),
      later: more.filter((h, i) => !hashes.includes(h) && more.indexOf(h) === i) };
  }
  state.lost = [];
  function keepPlace(p, hash = p.dest) {
    if (p.popout) {
      const rec = popSaved(p.popout);
      if (rec) state.pendingPopouts = (state.pendingPopouts || []).concat({ ...rec, hash });
      return;
    }
    const at = state.panes.filter((q) => !q.newChatPending).indexOf(p);
    if (at >= 0 && isChatRoute(hash)) state.lost.push({ hash, at });
  }
  function dropBoot(p) {
    const r = p.boot;
    if (r && r.use === p.use && !r.timedOut && !p.ready) return;
    if (r && r.use === p.use && r.timedOut && blankStartupPage(hashOf(p.view.webContents)) && !holderOf(r.target, p)) keepPlace(p, r.target);
    p.boot = null;
    p.want = null;
  }
  function savedPopouts() {
    const wait = state.pendingPopouts || [];
    for (let i = wait.length - 1; i >= 0; i--) if (paneShowing(wait[i].hash) || popoutShowing(wait[i].hash)) wait.splice(i, 1);
    return state.popouts.map(popSaved).filter(Boolean).concat(wait);
  }
  function writePanes() {
    if (state.keepUnverifiedLayout && !state.panes.length) return;
    if (state.pendingRestore || state.restoring || !state.win || state.win.isDestroyed()) return;
    state.keepUnverifiedLayout = false;
    const rec = layoutRecord(), hashes = rec.hashes.concat(rec.later);
    if (state.protectEmptySave) {
      if (!hashes.length && !recentRoute(hashOf(state.win.webContents))) return;
      state.protectEmptySave = false;
    }
    const popouts = savedPopouts();
    const main = hashes.length ? null : singleChatToSave(popouts);
    const layout = main ? { hashes: [main], weights: [1], focused: 0, standalone: true }
      : { hashes, weights: rec.weights.concat(rec.later.map(() => 1)), focused: rec.focused };
    if (hashes.length === 1 && recentRoute(hashes[0])) layout.standalone = true;
    const data = JSON.stringify({ ...layout, popouts, savedAt: new Date().toISOString() });
    const sig = data.replace(/"savedAt":"[^"]*"/, "");
    if (sig === state.savedSig) { state.saveDue = false; return; }
    const tmp = PANES_FILE + ".tmp";
    try { require("fs").writeFileSync(tmp, data); require("fs").renameSync(tmp, PANES_FILE); state.savedSig = sig; state.saveDue = false; } catch (e) { state.saveDue = true; log(`panes not saved: ${e}`); }
  }
  function savePanesSoon() {
    state.saveDue = true;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => { state.saveTimer = null; if (!globalThis.__t3splitQuitting) writePanes(); }, 250);
  }
  function flushPanes() {
    if (globalThis.__t3splitQuitting) return;
    if (!state.saveDue && (state.panes.length || !recentRoute(state.mainLastChat))) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    writePanes();
  }
  function readSavedPanes() {
    try {
      const d = JSON.parse(require("fs").readFileSync(PANES_FILE, "utf8"));
      const all = Array.isArray(d.hashes) ? d.hashes.map(h => typeof h === "string" ? recentRoute(h) || h : h) : [];
      const idx = [];
      const local = t3db.localEnv();
      let unavailable = false;
      all.forEach((h, i) => {
        const ref = savedIdentity(h);
        if (!ref || all.indexOf(h) !== i) return;
        const verified = !local ? null : ref.env === local ? threadLive(ref.id) : true;
        if (verified == null) unavailable = true;
        if (verified === true) idx.push(i);
      });
      if (unavailable) return {hashes:[],unverified:true};
      if (!idx.length) return null;
      if (idx.length === 1 && (d.standalone === true || all.length > 1)) {
        const main = recentRoute(all[idx[0]]);
        if (!main) return null;
        return { hashes: [main], standalone: true, weights: [1], focused: 0 };
      }
      const hashes = idx.map((i) => all[i]);
      const weights = Array.isArray(d.weights) && d.weights.length === all.length ? idx.map(i => d.weights[i]) : null;
      return { hashes, weights, focused: Math.max(0, hashes.indexOf(all[d.focused])) };
    } catch { return null; }
  }
  function readSavedPopouts() {
    try {
      const d = JSON.parse(require("fs").readFileSync(PANES_FILE, "utf8"));
      const seen = new Set();
      const list = (Array.isArray(d.popouts) ? d.popouts : [])
        .map(s => s && typeof s.hash === "string" ? {...s, hash:recentRoute(s.hash) || s.hash} : s)
        .filter((s) => s && typeof s.hash === "string" && isChatRoute(s.hash)
        && !s.hash.startsWith("#/draft/") && !seen.has(s.hash) && seen.add(s.hash)).slice(0, 8);
      return list.length ? list : null;
    } catch { return null; }
  }
  function savedIdentity(route) {
    if (typeof route !== "string" || !recentRoute(route)) return null;
    const [env, raw] = recentRoute(route).slice(2).split("/");
    try { return {env, id:decodeURIComponent(raw)}; } catch { return null; }
  }
  function savedPaneRoute(p) {
    const h = paneHash(p), r = p.boot;
    if (r && r.use === p.use && (!p.want || sameChat(p.want, r.target)) &&
        (blankStartupPage(h) || !p.ready)) {
      if (!r.timedOut || !holderOf(r.target,p)) return r.target;
      p.boot = null;
    }
    return recentRoute(h) || h;
  }
  function blankStartupPage(h) {
    return !h || h === "#" || h === "#/" || h.startsWith("#/draft/");
  }
  const slotName = (p) => p.popout ? "pop-out" : "slot " + (state.panes.indexOf(p) + 1);
  function watchSavedPane(p, route) {
    const ref = savedIdentity(route);
    if (!ref) return;
    p.boot = { ...ref, target:route, use:p.use, started:0, until:0,
      retryAt:0, attempts:0, confirmed:false, timedOut:false };
  }
  function startupPane(p) {
    const r = p.boot;
    if (!r) return null;
    if (p.use !== r.use || p.spare || p.newChatPending || (p.want && !sameChat(p.want, r.target))) {
      p.boot = null;
      return null;
    }
    return r;
  }
  function inspectStartupPane(target, env, id, generation, retry, expires, observed, allowFallback) {
    const api = window.__t3split;
    if ((api && api.gen !== generation) || Date.now() >= expires) return "loading";
    const hash = location.hash || "#/", there = hash.split("?")[0].replace(/\/+$/, "") === target;
    if (hash.startsWith("#/draft/") && api?.draftVisitTouched) return "touched";
    let status;
    try { status = api?.restoreStatus?.(env,id); } catch {}
    if (status === "edited" && !there) return status;
    if (there) {
      if (status === "matched") return "matched";
      if ((!status || status === "unknown") && document.querySelector('main [contenteditable="true"],main textarea:not(.xterm-helper-textarea)')) return "address";
      return "loading";
    }
    if (!hash.startsWith("#/draft/") && hash !== "#/" && hash !== "#") return "other";
    if (!status && api) {
      const box = document.querySelector('[data-chat-composer-form] [contenteditable="true"],[data-chat-composer-form] textarea');
      if (box && ((box.value || box.textContent || "").replace(/[\s\u200B]/g, "") ||
          document.querySelector('[data-chat-composer-form] :is(img,video,[data-attachment-id],[data-slot="attachment"])'))) return "edited";
      if (box) status = "blank";
    }
    if (!retry || hash !== observed || status !== "blank" ||
        document.querySelector('[role="dialog"],[role="alertdialog"]')) return "loading";
    let known;
    try { known = api?.restoreHasChat?.(env,id); } catch {}
    if (known === false || (!allowFallback && !known)) return "waiting";
    location.replace(target);
    return "retried";
  }
  async function checkStartupPane(p, wc, r) {
    const now = Date.now();
    const hash = hashOf(wc);
    if (!r.until) { r.started = now; r.until = now + 20000; }
    if (now >= r.until) return sameChat(hash, r.target) ? "slow" : "timeout";
    if (blankStartupPage(hash) && holderOf(r.target, p)) {
      p.boot = null;
      log(`restore: another view already has the chat of ${slotName(p)}`);
      return "cancelled";
    }
    const retry = blankStartupPage(hash) && now >= r.retryAt && r.attempts < 4 && !state.dialog;
    const args = [r.target, r.env, r.id, GEN, retry, Math.min(r.until, now+500),
      hash === "#" ? "#/" : hash, now - r.started >= 8000];
    const result = await js(wc, `(${inspectStartupPane.toString()})(...${JSON.stringify(args)})`, 550, "loading");
    if (startupPane(p) !== r || core.disposed) return "cancelled";
    if (result === "waiting") r.retryAt = Date.now()+500;
    if (result === "retried") {
      r.attempts++;
      r.retryAt = Date.now() + 400 * (2 ** r.attempts);
      log(`restore: retry ${r.attempts} for ${slotName(p)}, T3 had put ${hash} there`);
    }
    if ((result === "matched" || result === "address") && sameChat(hashOf(wc), r.target)) return result;
    if (result === "edited" || result === "touched" || result === "other") {
      if (result === "edited" && !p.ready) keepPlace(p, r.target);
      p.boot = null;
      log(`restore: ${slotName(p)} no longer waits for its saved chat (${result === "edited" ? "the new chat there has text or a file" : result === "touched" ? "the page there was used" : "another page is open there"}): ${hash}`);
      return "cancelled";
    }
    return "loading";
  }
  function startupNavigation(p, wc) {
    const r = startupPane(p);
    if (!r) return false;
    const h = hashOf(wc);
    if (sameChat(h, r.target)) {
      if (r.timedOut) p.boot = null;
      return false;
    }
    const late = r.timedOut || r.confirmed && Date.now() >= r.until;
    if (late && blankStartupPage(h)) log(`restore: T3 put ${h} in the place of the saved chat of ${slotName(p)}, too late to be undone`);
    if (!blankStartupPage(h) && !late) log(`restore: ${slotName(p)} no longer waits for its saved chat ${r.target}: its page went to ${h || "no address"}`);
    if (!blankStartupPage(h) || late && !r.timedOut) { p.boot = null; return false; }
    if (r.timedOut) return false;
    if (p.ready) {
      r.confirmed = false;
      p.want = r.target;
      p.reveal(r.target);
      layout();
    }
    return true;
  }
  function restorePanes(hashes, was, fromDisk = false) {
    const idx = [];
    hashes.forEach((h, i) => { if (typeof h === "string" && isChatRoute(h) && hashes.indexOf(h) === i) idx.push(i); });
    if (!idx.length || (idx.length === 1 && hashes.length > 1)) {
      if (idx.length && state.win && !state.win.isDestroyed()) goPage(state.win.webContents, hashes[idx[0]]);
      return false;
    }
    for (const i of idx) {
      const p = makePane(hashes[i]);
      if (fromDisk) watchSavedPane(p, hashes[i]);
      state.panes.push(p);
    }
    const w = was && Array.isArray(was.weights) && was.weights.length === hashes.length && idx.length === hashes.length ? was.weights : [];
    if (w.length && w.every((v) => Number.isFinite(v) && v > 0)) {
      const sum = w.reduce((a, b) => a + b, 0);
      state.panes.forEach((p, k) => { p.weight = (w[k] * w.length) / sum; });
    }
    const fh = was && Number.isInteger(was.focused) ? hashes[was.focused] : null;
    const fi = fh ? idx.findIndex((i) => hashes[i] === fh) : -1;
    state.focused = state.panes[fi >= 0 ? fi : 0];
    state.refocus = state.focused;
    state.refocusUntil = Date.now() + 5000;
    layout();
    return true;
  }
  function mergeSaved(saved, why) {
    let added = 0;
    for (const h of saved.hashes) {
      if (typeof h !== "string" || !isChatRoute(h) || holderOf(h)) continue;
      const p = makePane(h);
      if (why === "merged") watchSavedPane(p, h);
      state.panes.push(p);
      added++;
    }
    if (added) layout();
    log(`restore ${why}: ${added} of ${saved.hashes.length} saved chats added beside the ${state.panes.length - added} open`);
    savePanesSoon();
  }
  function startupAction() {
    return state.startupEdit || ((state.userSeq || 0) !== (state.passiveStartupSeq || 0));
  }
  function forgetEarlyInput() { state.passiveStartupSeq = state.userSeq || 0; state.startupEdit = false; }
  const justActed = () => startupAction() && Date.now() - (state.lastInput?.at || 0) < 1000;
  function inspectStartupPage(expected) {
    const api = window.__t3split;
    const route = location.hash && location.hash !== "#" ? location.hash : "#/";
    if (!api || route !== expected || document.documentElement.classList.contains("t3s-split")) return "loading";
    if (api.hasVisibleDialog?.()) return "loading";
    const box = document.querySelector('main [contenteditable="true"],main textarea:not(.xterm-helper-textarea)');
    if ((box?.value || box?.textContent || "").replace(/[\s\u200B]/g, "") ||
        document.querySelector('[data-chat-composer-form] :is([data-attachment-id],[data-slot="attachment"],[data-lexical-decorator],input[type="file"][value]:not([value=""]))')) return "draft";
    const blank = route === "#/" || route.startsWith("#/draft/");
    if (!box) api.restoreTouched = false;
    else if (blank && api.restoreTouched) return "input";
    if (route.startsWith("#/draft/") && typeof api.archiveDraftStatus === "function") {
      const id = decodeURIComponent(route.slice(8).split(/[/?#]/,1)[0]);
      const status = api.archiveDraftStatus(id, { startup: true });
      if (status === "edited") return "draft";
      if (status !== "blank") return "loading";
    }
    return "ready";
  }
  const PAGE_MS = 120000;
  function restoreSingleChat(saved) {
    const win = state.win, wc = win.webContents, target = saved.hashes[0];
    const currentWindow = () => state.win === win && !win.isDestroyed() && alive(wc);
    const from = hashOf(wc);
    const ref = savedIdentity(target);
    if (!ref) return;
    const guard = saved.singleGuard || (saved.singleGuard = {until:Date.now()+20000, waitUntil:Date.now()+PAGE_MS, attempts:0, retryAt:0});
    if (recentRoute(from) === target) {
      if (!startupAction()) state.singleWatch = saved;
      noteMainChat(target);
      log("restore: single chat already open");
      return;
    }
    if (state.newChatBusy ||
        (from !== "#/" && from !== "#" && !from.startsWith("#/draft/")) || popoutShowing(target)) {
      log("restore: kept the current page or user selection");
      savePanesSoon();
      return;
    }
    state.restoring = saved;
    let until = Math.min(guard.until, Date.now()+5000);
    const finish = (message, remember = true) => {
      if (state.restoring !== saved) return;
      state.restoring = null;
      log(message);
      if (remember && currentWindow()) savePanesSoon();
    };
    const notYet = () => { if (Date.now() < guard.waitUntil) { guard.until = Date.now() + 20000; until = Date.now() + 5000; } };
    const keepSaved = (message) => {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
      state.protectEmptySave = true;
      finish(message, false);
    };
    const attempt = () => {
      if (state.restoring !== saved) return;
      if (!currentWindow() || state.panes.length || state.newChatBusy || popoutShowing(target)) return finish("restore: single chat superseded");
      const current = hashOf(wc);
      if (recentRoute(current) === target) {
        noteMainChat(target);
        forgetEarlyInput();
        state.singleWatch = saved;
        return finish("restore: reopened one chat in the main window");
      }
      if (current !== "#/" && current !== "#" && !current.startsWith("#/draft/")) return finish("restore: kept the new page");
      if (state.dialog || justActed()) { notYet(); if (Date.now() < until) { setTimeout(attempt, 250); return; } }
      if (Date.now() >= until || guard.attempts >= 4) return keepSaved("restore: single chat did not open in time, kept the saved chat");
      if (Date.now() < guard.retryAt) { setTimeout(attempt, 200); return; }
      const expires = Math.min(until, Date.now() + 500);
      const code = `(() => {
      if (Date.now() >= ${expires}) return;
      const found = (${inspectStartupPage.toString()})(${JSON.stringify(current === "#" ? "#/" : current)});
      if (found === "input" || found === "draft") return "edited";
      if (found !== "ready") return;
      if (typeof window.__t3split.restoreHasChat === "function") {
        let known;
        try { known = window.__t3split.restoreHasChat(${JSON.stringify(ref.env)}, ${JSON.stringify(ref.id)}); } catch {}
        if (known === false || (!known && Date.now() < ${guard.until-12000})) return "waiting";
      }
      location.hash = ${JSON.stringify(target)};
      return "requested";
    })()`;
      js(wc, code, 500).then(result => {
        if (!result) notYet();
        if (result === "waiting" || result === "requested") {
          until = guard.until;
          if (result === "requested") guard.attempts++;
          guard.retryAt = Date.now() + (result === "waiting" ? 500 : 400 * (2 ** guard.attempts));
        }
        if (result === "edited") return keepSaved("restore: kept the draft being edited, and the saved chat");
        if (state.restoring === saved) setTimeout(attempt, 150);
      });
    };
    attempt();
  }
  function restoreFromDisk() {
    const saved = state.pendingRestore;
    if (!saved) return;
    if (saved.unverified) {
      if (saved.checking) return;
      state.keepUnverifiedLayout = true;
      if (!saved.until) saved.until = Date.now()+PAGE_MS;
      if (Date.now() >= saved.until) {
        state.pendingRestore = null;
        state.keepUnverifiedLayout = true;
        log("restore: local records unavailable, kept saved layout for the next startup"); return;
      }
      saved.checking = true;
      const count = saved.retries = (saved.retries || 0) + 1;
      setTimeout(() => {
        if (state.pendingRestore !== saved) return;
        saved.checking = false;
        if (saved.retries !== count) return;
        const refreshed = readSavedPanes();
        if (!refreshed?.unverified) {
          if (refreshed) state.keepUnverifiedLayout = false;
          state.pendingRestore = refreshed;
        }
        restoreFromDisk();
      }, Math.min(200 * count,1000,saved.until-Date.now()));
      return;
    }
    state.pendingRestore = null;
    if (saved.standalone && state.panes.length) { log("restore: kept the new split"); savePanesSoon(); return; }
    if (!state.win || state.win.isDestroyed()) { log("restore skipped: no window"); return; }
    if (saved.standalone) { restoreSingleChat(saved); return; }
    log(`restore starting: ${saved.hashes.length} chats`);
    state.restoring = saved;
    const away = () => !!state.dialog || isFullPage(hashOf(state.win.webContents));
    const win = state.win, wc = win.webContents;
    const savedRoutes = new Set(saved.hashes.map(recentRoute).filter(Boolean));
    const belongs = h => savedRoutes.has(recentRoute(h));
    const keys = saved.hashes.map(savedIdentity).filter(Boolean).map(ref => ref.env + ":" + ref.id);
    const started = Date.now();
    let waits = 0, told = false;
    const again = why => {
      if (!waits++) log("restore: waiting (" + why + ")");
      setTimeout(begin, 250);
    };
    const over = () => state.restoring !== saved || state.win !== win || win.isDestroyed() || !alive(wc);
    const busy = () => state.newChatBusy || !!state.hold || state.panes.some(p => p.newChatPending);
    const join = () => {
      state.restoring = null;
      let first = null;
      if (!state.panes.length && saved.hashes.some(h => !holderOf(h))) {
        first = takePane(hashOf(wc));
        state.panes.push(first);
        state.focused = first;
      }
      mergeSaved(saved, "merged");
      if (first && !inSideBox()) focusWhenShown(first);
    };
    const begin = async () => {
      if (over()) {
        if (state.restoring === saved) { state.restoring = null; log("restore: stopped, T3's window is gone"); }
        return;
      }
      if (busy()) return again("a new chat is opening");
      if (justActed()) return again("a key or click just now");
      if (state.panes.length) return join();
      if (!away() && Date.now() < started + 4000) {
        const known = await js(wc, `window.__t3forkTree?.restoreReady?.(${JSON.stringify(keys)})`, 600);
        if (over() || known === false) return again("T3's list of chats");
      }
      const current = hashOf(wc), acted = startupAction();
      if (away() && acted) return again("Settings or a dialog");
      if (!away() && (!belongs(current) || acted)) {
        const blank = blankStartupPage(current);
        if (!blank && !acted && Date.now() < started + 8000) return again("different page");
        const found = await js(wc, `(${inspectStartupPage.toString()})(${JSON.stringify(current === "#" ? "#/" : current)})`, 600);
        if (over() || busy() || justActed() || state.panes.length || away() || hashOf(wc) !== current) return again("page changed");
        if (found === "draft" || found === "input") {
          if (!told) { told = true; toast("Your saved chats are still there. They open beside the next chat you open or send."); }
          return again("the page is in use");
        }
        if (found !== "ready") return again("page not ready");
        if (!blank && !belongs(current)) return join();
      }
      if (waits) log("restore: startup page ready after " + waits + " waits");
      state.restoring = null;
      const hide = away();
      if (hide) state.hidden = true;
      const his = acted ? saved.hashes.findIndex(h => sameChat(h, current)) : -1;
      forgetEarlyInput();
      let ok = false;
      try { ok = restorePanes(saved.hashes, his < 0 ? saved : { ...saved, focused: his }, true); } catch (e) { log(`restore failed: ${e && e.stack || e}`); }
      if (!ok) {
        if (!state.panes.length) state.hidden = !!state.dialog;
        log("restore: fewer than 2 chats came back"); savePanesSoon(); return;
      }
      if (hide) { log("restore: Settings or a dialog is showing; the panes wait under it"); layout(); }
      else setHidden(false);
      warmSpares(300);
      log(`restore: created ${state.panes.length} slots, awaiting chat verification`);
    };
    setTimeout(begin, 100);
  }

  return { singleChatToSave, layoutRecord, keepPlace, dropBoot, writePanes, savePanesSoon, flushPanes, readSavedPanes, readSavedPopouts,
    savedIdentity, savedPaneRoute, blankStartupPage, watchSavedPane, startupPane, checkStartupPane, startupNavigation,
    restorePanes, mergeSaved, startupAction, restoreSingleChat, restoreFromDisk };
};
