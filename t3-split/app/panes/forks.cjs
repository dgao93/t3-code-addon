"use strict";
const t3db = require("../../t3db.cjs");

module.exports = (core) => {
  const { state, GEN, log, alive, call, chatKey, localChatId, hashOf, routeFor, isChatRoute, chatIdOf } = core;
  const { popNotice, takePane, closePane, focusedPane, paneShowing, paneHash, splitAfter, goPage, roomForAnother,
    paneTakesKeys } = core.later;

  const FORK_MS = 15000;
  state.forkArms = new Map();
  state.forkFlight = new Map();
  const RUN_RE = /^run:thread:(.+):ordinal:\d+$/;
  const runChat = (run) => { const m = RUN_RE.exec(String(run || "")); try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; } };
  function forkArm(owner, hash, via, runId) {
    const now = Date.now();
    for (const [k, a] of state.forkArms) if (now - a.at > FORK_MS) state.forkArms.delete(k);
    const wc = owner === "main" ? state.win.webContents : owner.view.webContents;
    if (!alive(wc) || (owner !== "main" && owner.spare)) return null;
    const from = hash && isChatRoute(hash) ? hash : hashOf(wc);
    if (!chatIdOf(from)) return null;
    if (!localChatId(from)) { log(`fork: ${from} is on another machine; left to T3`); return null; }
    const arm = { owner, from, at: now, asked: state.newChatsAsked, via: via || null, runId: runId || null };
    state.forkArms.set(wc.id, arm);
    log(`fork: ${via ? `${via} asked for a fork` : "Fork clicked"} on ${owner === "main" ? "the main page" : "pane " + state.panes.indexOf(owner)}, ${from}${runId ? `, reply ${runId}` : ""}`);
    return arm;
  }
  function forkBusy(owner) {
    const wc = owner === "main" ? state.win.webContents : owner.view.webContents;
    if (!alive(wc)) return false;
    const now = Date.now(), a = state.forkArms.get(wc.id), f = state.forkFlight.get(wc.id);
    if (a && now - a.at < FORK_MS) return true;
    if (f && now - f.at < FORK_MS + 6000) return true;
    return owner !== "main" && !!owner.forkBack;
  }
  const forkKeyChar = (input) => {
    const k = input && input.key, mods = (input && Array.isArray(input.modifiers)) ? input.modifiers : [];
    if (mods.some((m) => /^alt ?gr(aph)?$/i.test(String(m)))) return false;
    return typeof k === "string" && (k.toLowerCase() === "f" || (/^[^\x00-\x7f]$/u.test(k) && /^\p{L}$/u.test(k)));
  };
  const forkForget = (wc) => { try { if (alive(wc)) { if (state.forkArms.get(wc.id)?.via) call(wc, "window.__t3split.forkAsk = null"); state.forkArms.delete(wc.id); state.forkFlight.delete(wc.id); } } catch {} };
  function withDb(fn) {
    return t3db.use((q) => fn({ prepare: (sql) => q.stmt(sql) }));
  }
  function forkLineage(id, from, run) {
    try {
      return withDb((db) => {
        const r = db.prepare("select payload_json from orchestration_v2_projection_threads where thread_id = ?").get(id);
        if (!r) return null;
        const p = JSON.parse(r.payload_json) || {};
        const lin = p.lineage || {};
        const out = { fork: lin.relationshipToParent === "fork", parent: (p.forkedFrom && p.forkedFrom.threadId) || lin.parentThreadId || null, run: (p.forkedFrom && p.forkedFrom.runId) || null };
        if (from && run) {
          out.runInFrom = !!db.prepare("select 1 from orchestration_v2_projection_runs where run_id = ? and thread_id = ?").get(run, from);
          if (!out.runInFrom) {
            const t = db.prepare("select fork_run_ids_json from orchestration_v2_projection_threads where thread_id = ?").get(from);
            try { out.runInFrom = (JSON.parse((t && t.fork_run_ids_json) || "[]") || []).includes(run); } catch {}
          }
        }
        return out;
      });
    } catch (e) { return { error: String(e && e.message || e) }; }
  }
  function forkNav(owner, wc) {
    const arm = state.forkArms.get(wc.id);
    if (!arm) return;
    const to = hashOf(wc), id = localChatId(to);
    if (to === arm.from || (id && chatKey(to) === chatKey(arm.from))) return;
    state.forkArms.delete(wc.id);
    const ms = Date.now() - arm.at;
    if (arm.owner !== owner) return;
    if (ms > FORK_MS) { log(`fork: the address changed ${ms} ms after the click, too late to count; left to T3`); return; }
    if (!id) { log(`fork: the next address was not another chat (${to}); left alone`); return; }
    let tries = 0, err = null;
    state.forkFlight.set(wc.id, arm);
    const end = () => { if (state.forkFlight.get(wc.id) === arm) state.forkFlight.delete(wc.id); };
    const check = () => {
      if (core.disposed || !alive(wc) || hashOf(wc) !== to) { end(); log(`fork: the page moved on before the check; left alone (${to})`); return; }
      const l = forkLineage(id, chatIdOf(arm.from), arm.runId);
      err = l && l.error ? l.error : null;
      if (!l || err || !l.parent) {
        if (++tries < 50) { setTimeout(check, 100); return; }
        end();
        log(`fork: ${err ? `T3's database not read (${err})` : !l ? "the new chat is not in T3's database" : "the new chat names no parent"} after 5 s; left to T3 (${to})`);
        return;
      }
      end();
      const viaRun = !!(arm.runId && l.run === arm.runId && l.parent === runChat(arm.runId) && l.runInFrom);
      if (!l.fork || (l.parent !== chatIdOf(arm.from) && !viaRun)) { log(`fork: ${to} is not a fork of ${arm.from}; left alone`); return; }
      if (arm.via && !arm.runId) { log(`fork: ${to} came before the reply was named; left alone`); return; }
      if (arm.runId && l.run && l.run !== arm.runId) { log(`fork: ${to} forks ${l.run}, not ${arm.runId} that ${arm.via || "the click"} named; left alone`); return; }
      forkBeside(arm, to, ms);
    };
    setTimeout(check, 0);
  }
  function forkBeside(arm, to, ms) {
    const w = state.win;
    if (!w || w.isDestroyed()) return;
    const say = (m, n) => { log(`fork beside${arm.via ? ` (${arm.via})` : ""}: ${m} (the page moved ${ms} ms after the click)`); if (arm.via && (n || arm.partial)) forkNotice(n === NO_ROOM && arm.partial ? "No room for another pane, so the fork opened in place of the chat. The running reply is not included." : n && arm.partial ? `${n} ${PARTIAL_NOTE}` : n || PARTIAL_NOTE); };
    const NO_ROOM = "No room for another pane, so the fork opened in place of the chat. The chat is still in the sidebar.";
    const ask = state.newChatsAsked !== arm.asked ? { seq: -1 } : undefined;
    const IN_SIDEBAR = "The fork was made, but the panes changed meanwhile. Find it in the sidebar.";
    if (state.hidden) { say(`skipped, Settings or a dialog is showing; T3 showed the fork in place of ${arm.from}`, "Settings or a dialog opened, so the fork opened in place of the chat. The chat is still in the sidebar."); return; }
    if (arm.owner === "main") {
      if (state.panes.length) {
        const at = state.panes.findIndex((p) => chatKey(paneHash(p)) === chatKey(arm.from));
        if (at < 0 || !roomForAnother()) { say("skipped, the main page is under the panes", IN_SIDEBAR); return; }
        splitAfter(at, to, undefined, ask);
        say(`the fork opens beside pane ${at}: ${to}`);
        return;
      }
      if (!roomForAnother()) { say(`no room for another pane; T3 showed the fork in place of ${arm.from}`, NO_ROOM); return; }
      const first = takePane(arm.from);
      state.panes.push(first);
      state.focused = first;
      splitAfter(0, to, undefined, ask);
      say(`the chat stays, the fork opens beside it: ${to}`);
      return;
    }
    const p = arm.owner;
    if (!state.panes.includes(p) || p.spare) { say("skipped, its pane was closed", IN_SIDEBAR); return; }
    if (!roomForAnother()) { say(`no room for another pane; T3 showed the fork in place of ${arm.from}`, NO_ROOM); return; }
    p.want = arm.from;
    const back = p.forkBack = { hash: arm.from };
    p.view.webContents.executeJavaScript(`location.replace(${JSON.stringify(arm.from)}); 0`).catch(() => {});
    const s = state.panes.indexOf(p);
    splitAfter(s, to, undefined, ask);
    say(`pane ${s} back on its chat, the fork opens right after it: ${to}`);
    setTimeout(() => {
      if (core.disposed || p.forkBack !== back) return;
      p.forkBack = null;
      if (!state.panes.includes(p) || !alive(p.view.webContents)) return;
      const h = hashOf(p.view.webContents);
      if (h === arm.from || (chatKey(h) && chatKey(h) === chatKey(arm.from))) return;
      if (p.want === arm.from) p.want = null;
      if (paneShowing(h, p)) { log(`fork beside: pane did not go back to ${arm.from}; it showed the fork twice and was closed`); closePane(p); }
      else log(`fork beside: pane did not go back to ${arm.from}; it shows ${h}`);
    }, 5000);
  }

  function forkNotice(text, owner) {
    if (owner && owner !== "main" && owner.popout) { popNotice(owner.popout, String(text)); return; }
    if (state.win && !state.win.isDestroyed()) call(state.win.webContents, `window.__t3split.toast && window.__t3split.toast(${JSON.stringify(String(text))})`);
  }
  const RUN_DONE = new Set(["completed", "failed", "interrupted", "cancelled"]);
  const RUN_FRESH_MS = 30 * 60000;
  function chatRuns(id) {
    try {
      return withDb((db) => {
        const own = db.prepare("select run_id, status, requested_at from orchestration_v2_projection_runs where thread_id = ? and status <> 'rolled_back' order by ordinal desc limit 10").all(id);
        let inherited = [];
        const t = db.prepare("select fork_run_ids_json from orchestration_v2_projection_threads where thread_id = ?").get(id);
        try { inherited = (JSON.parse((t && t.fork_run_ids_json) || "[]") || []).filter((x) => typeof x === "string").reverse(); } catch {}
        const status = db.prepare("select status from orchestration_v2_projection_runs where run_id = ?");
        const old = [];
        for (const r of inherited) {
          if (old.length === 10) break;
          const s = (status.get(r) || {}).status || "completed";
          if (s !== "rolled_back") old.push({ id: r, status: s });
        }
        const runs = own.filter((r) => RUN_DONE.has(r.status)).map((r) => ({ id: r.run_id, status: r.status })).concat(old);
        const live = own.filter((r) => !RUN_DONE.has(r.status));
        const fresh = live.some((r) => !(Date.parse(r.requested_at) < Date.now() - RUN_FRESH_MS));
        return { runs, running: live.length > 0, runningFresh: fresh };
      });
    } catch (e) { return { error: String(e && e.message || e) }; }
  }
  function chatTitle(id) {
    try { return withDb((db) => { const r = db.prepare("select title from orchestration_v2_projection_threads where thread_id = ?").get(id); return r && typeof r.title === "string" ? r.title : null; }); } catch { return null; }
  }
  const RUNNING_NOTE = "No reply has finished yet. Fork once the first one is done.";
  const PARTIAL_NOTE = "Forked from the reply before the running one. The running reply is not included.";
  function forkBlocked(id, hash, r) {
    if (state.hidden) return { log: `skipped, Settings or a dialog is showing (${hash})`, note: "Close Settings or the dialog first, then fork the chat." };
    if (!id) return { log: `skipped, not a sent chat (${hash})`, note: "This chat has no reply to fork yet." };
    if (!localChatId(hash)) return { log: `skipped, on another machine (${hash})`, note: "This chat is on another machine. Open it and use the Fork button under its last reply." };
    if (!r) r = chatRuns(id);
    if (r.error) return { log: `skipped, T3's database not read (${r.error})`, note: "Could not fork: T3's chat data could not be read." };
    if (r.running && !r.runs.some((x) => x.status === "completed")) return { log: `skipped, a reply is still running in ${hash} and none has finished before it`, note: RUNNING_NOTE };
    if (!r.runs.length) return { log: `skipped, no reply yet in ${hash}`, note: "This chat has no reply to fork yet." };
    return null;
  }
  const FORK_PAGE = function (runs, expect, checkStop, gen, ask) {
    return new Promise((resolve) => {
      const api = window.__t3split;
      if (!api || api.gen !== gen) { resolve("dropped"); return; }
      api.forkAsk = ask;
      const fiberOf = (el) => {
        const keys = Object.keys(el), k = keys.find((x) => x.startsWith("__reactFiber")), pk = keys.find((x) => x.startsWith("__reactProps"));
        let f = k ? el[k] : null;
        if (f && pk && f.memoizedProps !== el[pk] && f.alternate && f.alternate.memoizedProps === el[pk]) f = f.alternate;
        return f;
      };
      const runOf = (b) => { let f = fiberOf(b), n = 0; while (f && n++ < 40) { const p = f.memoizedProps; if (p && p.projectedItem && p.projectedItem.item) return p.projectedItem.item.runId; f = f.return; } return null; };
      const isAct = (f) => { const v = f && f.memoizedProps && f.memoizedProps.value; return v && typeof v.onForkFromRun === "function" ? v.onForkFromRun : null; };
      const actUp = (el) => { let f = fiberOf(el), n = 0; while (f && n++ < 400) { const a = isAct(f); if (a) return a; f = f.return; } return null; };
      const actAnywhere = () => {
        const root = document.getElementById("root");
        const k = root && Object.keys(root).find((x) => x.startsWith("__reactContainer"));
        let top = k ? root[k] : null;
        if (top && top.stateNode && top.stateNode.current) top = top.stateNode.current;
        const stack = top ? [top] : [];
        for (let n = 0; stack.length && n < 200000; n++) {
          const f = stack.pop();
          const a = isAct(f);
          if (a) return a;
          if (f.sibling) stack.push(f.sibling);
          if (f.child) stack.push(f.child);
        }
        return null;
      };
      const chatOf = (run) => { const m = /^run:thread:(.+):ordinal:\d+$/.exec(run); try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; } };
      const shown = () => { const m = /^#\/([0-9a-f-]{36})\/([^/?]+)/i.exec(location.hash || ""); try { return m ? m[1].toLowerCase() + ":" + decodeURIComponent(m[2]) : null; } catch { return null; } };
      const t0 = Date.now();
      let seen = false;
      const tick = () => {
        try {
          if (window.__t3split !== api || api.forkAsk !== ask) { resolve("dropped"); return; }
          if (shown() === expect) seen = true;
          else if (seen) { resolve("moved " + location.hash); return; }
          if (seen) {
            const live = checkStop && document.querySelector('button:is([aria-label="Stop generation"], [aria-label="Stopping"]):not(.t3s-stop)') ? " live" : "";
            const btns = Array.from(document.querySelectorAll('button[aria-label="Fork from this response"]')).map((b) => ({ b, run: runOf(b) })).filter((x) => x.run);
            for (const run of runs) {
              const hit = btns.find((x) => x.run === run.id);
              if (hit) { if (hit.b.disabled) { resolve("busy, T3 is already forking it"); return; } hit.b.click(); resolve("clicked " + run.id + live); return; }
              if (run.status !== "completed") continue;
              if (!btns.length && Date.now() - t0 < 1500) break;
              const act = btns.length ? actUp(btns[btns.length - 1].b) : actAnywhere();
              if (!act) break;
              const src = chatOf(run.id);
              if (!src) { resolve("could not read the reply's chat from " + run.id); return; }
              Promise.resolve(act({ sourceThreadId: src, runId: run.id })).catch(() => {});
              resolve("called " + run.id + live); return;
            }
          }
          if (Date.now() - t0 > 6000) { resolve(!seen ? "moved " + location.hash + " (the chat never showed)" : document.querySelector('button[aria-label="Fork from this response"]') ? "no Fork button for the latest reply" : "no Fork button drawn"); return; }
        } catch (e) { resolve("error " + (e && e.message || e)); return; }
        setTimeout(tick, 150);
      };
      tick();
    });
  };
  function forkPageNote(r) {
    if (/^dropped\b/.test(r)) return "The chat's page changed before the fork started, so nothing was forked. Try again.";
    if (/^moved\b/.test(r)) return "Another chat opened before the fork started, so nothing was forked.";
    if (/^busy\b/.test(r)) return "T3 is already forking this chat.";
    if (/^could not read\b/.test(r)) return "Could not fork: T3's data for the latest reply could not be read.";
    if (/^no Fork button\b/.test(r)) return "Could not find a Fork button for this chat's latest finished reply. Try again in a moment.";
    return "Could not fork: the chat's page gave an error.";
  }
  function forkIn(owner, hash, via, r) {
    const where = owner === "main" ? "the main page" : `pane ${state.panes.indexOf(owner)}`;
    const say = (m, n) => { log(`fork (${via}): ${m}`); if (n) forkNotice(n, owner); };
    if (owner === "main" && state.panes.length) { say("skipped, the main page is under the panes", "The chat moved into a pane meanwhile. Fork it from there."); return; }
    if (owner !== "main" && (!state.panes.includes(owner) || !owner.ready)) { say(`skipped, ${where} is not drawn`, "The chat is still loading. Try again in a moment."); return; }
    if (forkBusy(owner)) { say(`skipped, a fork from ${where} is already on its way`, "A fork of this chat is already on its way."); return; }
    const id = chatIdOf(hash);
    if (!r && id) r = chatRuns(id);
    const stop = forkBlocked(id, hash, r);
    if (stop) { say(stop.log, stop.note); return; }
    const checkStop = !!r.running;
    if (r.runningFresh) log(`fork (${via}): a reply is still running in ${hash}; forking from the last finished reply before it, the running one left alone`);
    else if (checkStop) log(`fork (${via}): T3 lists a reply in ${hash} as unfinished for over ${RUN_FRESH_MS / 60000} min; forking from the last finished reply`);
    const wc = owner === "main" ? state.win.webContents : owner.view.webContents;
    const arm = forkArm(owner, hash, via);
    if (!arm) { say(`skipped, ${where} cannot be forked (${hash})`, "This chat has no reply to fork yet."); return; }
    arm.partial = !!r.runningFresh;
    const ask = state.forkAsks = (state.forkAsks || 0) + 1;
    wc.executeJavaScript(`(${FORK_PAGE.toString()})(${JSON.stringify(r.runs)}, ${JSON.stringify(chatKey(hash))}, ${checkStop}, ${GEN}, ${ask})`).then((res) => {
      const m = /^(clicked|called) (\S+)( live)?$/.exec(String(res));
      log(`fork (${via}): ${where}, ${hash}: ${m ? `${m[1] === "clicked" ? "pressed T3's Fork button" : "used the Fork button's own action"} for ${m[2]}${m[3] ? ", T3's Stop control showing" : ""}` : /^moved\b/.test(String(res)) ? `stopped, the page left the chat (${res})` : res}`);
      if (m) { arm.runId = m[2]; if (m[3]) arm.partial = true; return; }
      if (state.forkArms.get(wc.id) === arm) state.forkArms.delete(wc.id);
      forkNotice(forkPageNote(String(res)), owner);
    }).catch((e) => {
      if (state.forkArms.get(wc.id) === arm) state.forkArms.delete(wc.id);
      log(`fork (${via}): ${where} did not answer: ${e && e.message || e}`);
      forkNotice("Could not fork: the chat's page did not answer.", owner);
    });
  }
  function forkFocused(pane) {
    if (!state.win || state.win.isDestroyed()) return;
    if (pane && pane.popout) { log("fork (Ctrl+Alt+F): skipped, the chat is in its own window"); forkNotice("This chat is in its own window. Dock it back, then fork it.", pane); return; }
    let owner = "main";
    if (pane && state.panes.includes(pane) && paneTakesKeys(pane)) owner = pane;
    else if (state.panes.length) owner = focusedPane();
    forkIn(owner, owner === "main" ? hashOf(state.win.webContents) : paneHash(owner), "Ctrl+Alt+F");
  }
  function forkThread(hash, via) {
    const w = state.win;
    if (!w || w.isDestroyed() || core.disposed) return;
    const id = chatIdOf(hash), key = chatKey(hash), here = localChatId(hash);
    const r = here ? chatRuns(here) : null;
    const stop = forkBlocked(id, hash, r);
    if (stop) { log(`fork (${via}): ${stop.log}`); forkNotice(stop.note); return; }
    const pane = state.panes.find((p) => chatKey(paneHash(p)) === key);
    if (pane) { forkIn(pane, paneHash(pane), via, r); return; }
    if (state.popouts.some((x) => !x.gone && chatKey(paneHash(x.pane)) === key)) { log(`fork (${via}): skipped, ${hash} is in its own window`); forkNotice("This chat is in its own window. Dock it back, then fork it."); return; }
    const main = w.webContents;
    if (!state.panes.length && chatKey(hashOf(main)) === key) { forkIn("main", hashOf(main), via, r); return; }
    if (!roomForAnother()) { log(`fork (${via}): skipped, no room to open ${hash}`); forkNotice("No room for another pane. Close one, or make the window wider."); return; }
    if (state.panes.length) { const s = state.panes.indexOf(focusedPane()); log(`fork (${via}): ${hash} is not open; it opens after pane ${s} first`); splitAfter(s, hash); }
    else if (isChatRoute(hashOf(main))) { log(`fork (${via}): ${hash} is not open; it opens beside the main page's chat first`); splitAfter(0, hash); }
    else { log(`fork (${via}): ${hash} is not open; T3's page moves to it first`); goPage(main, hash); }
    const t0 = Date.now();
    const tick = () => {
      if (core.disposed) return;
      const p = state.panes.find((q) => q.ready && !q.newChatPending && chatKey(hashOf(q.view.webContents)) === key);
      if (p) { forkIn(p, hashOf(p.view.webContents), via); return; }
      if (!state.panes.length && chatKey(hashOf(main)) === key && !main.isLoading()) { forkIn("main", hashOf(main), via); return; }
      if (Date.now() - t0 > 20000) { log(`fork (${via}): ${hash} did not open within 20 s; not forked`); forkNotice("The chat did not open in time, so it was not forked."); return; }
      setTimeout(tick, 150);
    };
    setTimeout(tick, 150);
  }
  const FORK_LATE_MS = 400;
  function forkCtxNote(from, msg) {
    let hash = null;
    if (from === "main") {
      if (typeof msg.key === "string") hash = routeFor(msg.key.slice(0, 300));
      else if (!state.panes.length) hash = hashOf(state.win.webContents);
    } else if (state.panes.includes(from) && !from.spare && typeof msg.key !== "string") hash = paneHash(from);
    if (Date.now() - (state.forkMenuBare || 0) < FORK_LATE_MS) { if (hash) log(`fork menu: a note for ${hash} came after its menu; dropped`); state.forkCtx = null; return; }
    state.forkCtx = hash && chatIdOf(hash) ? { hash, at: Date.now() } : null;
  }
  function forkLabel(hash) {
    const t = String(chatTitle(chatIdOf(hash)) || "").replace(/\s+/g, " ").trim();
    if (!t) return "Fork thread";
    const chars = Array.from(t);
    const short = chars.length > 28 ? chars.slice(0, 27).join("").trimEnd() + "…" : t;
    return `Fork "${short.replace(/&/g, "&&")}"`;
  }
  function patchForkMenu() {
    const M = core.E.Menu, base = M.buildFromTemplate;
    const trackShelf = (item, hash, insideSnooze = false) => {
      if (!item || typeof item !== "object") return item;
      const name = String(item.label || "").replace(/&/g, "").trim();
      const snooze = insideSnooze || /^Snooze\b/i.test(name);
      if (snooze && Array.isArray(item.submenu)) {
        return { ...item, submenu: item.submenu.map(child => trackShelf(child, hash, true)) };
      }
      if ((!snooze && !/^Settle\b/i.test(name)) || typeof item.click !== "function") return item;
      const original = item.click;
      return { ...item, click: function (...args) {
        try {
          if (!core.disposed && state.win && !state.win.isDestroyed()) {
            call(state.win.webContents, `window.__t3forkTree?.watchShelving("native chat menu", ${JSON.stringify(hash)})`);
          }
        } catch (error) {
          log("Native undo tracking unavailable: " + error);
        }
        return original.apply(this, args);
      } };
    };
    const patched = function buildFromTemplate(template) {
      try {
        if (!core.disposed && Array.isArray(template)) {
          const labels = template.map((i) => i && i.label);
          const isThread = labels.includes("Rename thread") && labels.includes("Archive thread");
          const note = state.forkCtx;
          if (isThread) state.forkCtx = null;
          if (isThread && note && Date.now() - note.at < 1500) {
            let at = labels.findIndex((l) => l === "Pin thread" || l === "Unpin thread");
            if (at < 0) at = labels.indexOf("Find in thread");
            template = template.map(item => trackShelf(item, note.hash));
            if (localChatId(note.hash)) template.splice(at + 1, 0, { label: forkLabel(note.hash), click: () => { try { if (!core.disposed) forkThread(note.hash, "menu"); } catch (e) { log(`fork (menu): ${e && e.stack || e}`); } } });
          } else if (isThread) state.forkMenuBare = Date.now();
          const isProject = labels.includes("Project settings") && labels.includes("Copy path");
          const fn = state.folderCtx;
          if (isProject) state.folderCtx = null;
          if (isProject && !(fn && Date.now() - fn.at < 1500)) state.folderMenuBare = Date.now();
          if (isProject && fn && Date.now() - fn.at < 1500 && !fn.key.startsWith("\u0000")) {
            template = [{ label: "Rename", click: () => { try { if (!core.disposed && state.win && !state.win.isDestroyed()) call(state.win.webContents, `window.__t3split.renameFolder(${JSON.stringify(fn.key)})`); } catch (e) { log(`rename (menu): ${e}`); } } }, { type: "separator" }, ...template];
          }
        }
      } catch (e) { log(`fork menu: ${e}`); }
      return base.call(this, template);
    };
    M.buildFromTemplate = patched;
    state.offs.push(() => { if (M.buildFromTemplate === patched) M.buildFromTemplate = base; });
  }

  return { RUN_RE, forkArm, forkBusy, forkKeyChar, forkForget, withDb, forkLineage, forkNav, forkNotice, chatRuns,
    forkBlocked, FORK_PAGE, forkPageNote, forkIn, forkFocused, forkThread, FORK_LATE_MS, forkCtxNote, forkLabel, patchForkMenu };
};
