
part("sidebar/undo", (use) => (S) => {
  const W = window;
  const { rowOf, pageLog, keyOfHash, toast, ACTS, realAct, sidebarOwn, recordOf, fnFor, snoozedNow, onMenuOpen,
    listSettled, later } = S;

  const undoList = Array.isArray(W.__t3fUndoList) ? W.__t3fUndoList : (W.__t3fUndoList = []);
  const UNDO_MAX = 50;
  let undoSeq = undoList.reduce((highest, entry) => Math.max(highest, Number(entry.action) || 0), 0);
  for (const entry of undoList) if (!entry.action) entry.action = ++undoSeq;
  function noteShelved(env, id, title, kind, action) {
    if (!env || !id) return;
    for (let i = undoList.length - 1; i >= 0; i--) if (undoList[i].id === id && undoList[i].env === env) undoList.splice(i, 1);
    const actionId = action || ++undoSeq;
    const next = undoList.findIndex(entry => entry.action > actionId);
    undoList.splice(next < 0 ? undoList.length : next, 0, { env, id, title: String(title || "").trim() || "the chat", kind, at: Date.now(), action: actionId });
    if (undoList.length > UNDO_MAX) undoList.splice(0, undoList.length - UNDO_MAX);
  }
  function stillShelved(u) {
    const th = recordOf(u.env, u.id);
    if (!th) return true;
    if (th.archivedAt != null || th.deletedAt != null) return false;
    return u.kind === "snooze" ? snoozedNow(th, Date.now()) : th.settledOverride === "settled";
  }
  const shelfWord = (u) => u.kind === "snooze" ? "Woke" : "Un-settled";
  function newestAction() {
    const live = undoList.filter((u) => !u.undoing && stillShelved(u));
    if (!live.length) return [];
    const action = live[live.length - 1].action;
    return live.filter((entry) => entry.action === action);
  }
  function undoLast() {
    S.ownAt = 0;
    const batch = newestAction();
    if (!batch.length) {
      if (undoList.some((u) => u.undoing)) return "nothing";
      const stale = undoList.length; undoList.length = 0; if (stale) toast("Nothing left to un-settle"); return "nothing";
    }
    const steps = batch.map((entry) => { const kind = entry.kind === "snooze" ? "wake" : "unsettle"; return { entry, kind, name: ACTS[kind].fn, fn: fnFor(kind) }; });
    const missing = steps.find((step) => !step.fn);
    if (missing) { pageLog(`undo: T3's own ${missing.name} was not found; nothing done`); toast("Could not undo here. Use Un-settle in T3's Settled list."); return "not found"; }
    let sent = 0;
    for (const { entry, kind, name, fn } of steps) {
      pageLog(`undo: ${kind} on ${entry.id}, through T3's own ${name} (Ctrl+Z)`);
      const failed = (err) => pageLog(`undo: ${kind} failed: ${err && err.message || err}`);
      try { Promise.resolve(fn({ environmentId: entry.env, threadId: entry.id })).catch(failed); } catch (err) { failed(err); continue; }
      sent++; entry.undoing = true;
      const shown = S.home.find((row) => row.id === entry.id && row.env === entry.env);
      if (shown) S.expect(shown, kind);
    }
    if (!sent) { toast("Could not undo that."); return "failed"; }
    confirmUndo(batch, false);
    return steps.map((step) => `${step.kind}: ${step.entry.title}`).join("; ");
  }
  const afterT3Undo = (before) => confirmUndo(before, true);
  function confirmUndo(before, native) {
    let n = 0, last = -1;
    const tick = () => {
      if (S.stopped) return;
      S.ownAt = 0;
      const back = before.filter((u) => !stillShelved(u));
      const settling = native ? !back.length || back.length !== last : back.length < before.length;
      if (settling) { last = back.length; if (++n < 16) { later(tick, 200); return; } }
      for (const u of before) delete u.undoing;
      if (!back.length) {
        if (native) pageLog("undo: T3's own Ctrl+Z ran; nothing it brought back was on the add-on's list");
        else { pageLog("undo: T3 did not confirm it"); toast("T3 did not undo that. Use Un-settle in the Settled list."); }
        return;
      }
      for (const u of back) { const i = undoList.indexOf(u); if (i >= 0) undoList.splice(i, 1); }
      if (!native && back.length < before.length) { pageLog(`undo: ${back.length} of ${before.length} came back`); toast(`Undid ${back.length} of ${before.length} chats; T3 refused the rest.`); return; }
      pageLog(`undo: ${native ? "T3's own Ctrl+Z" : "Ctrl+Z"} brought back ${back.map((u) => u.id).join(", ")}`);
      toast(back.length === 1 ? `${shelfWord(back[0])} ${back[0].title}` : `${back.every((u) => u.kind === "snooze") ? "Woke" : "Un-settled"} ${back.length} chats`);
    };
    later(tick, 200);
  }
  function shelvedNow() {
    S.ownAt = 0;
    const o = sidebarOwn();
    if (!o.all) return null;
    const m = new Map(), now = Date.now();
    for (const t of o.all) {
      if (!t || !t.id || t.archivedAt != null || t.deletedAt != null) continue;
      const k = snoozedNow(t, now) ? "snooze" : t.settledOverride === "settled" ? "settle" : null;
      if (k) m.set(`${t.environmentId}:${t.id}`, { t, k });
    }
    return m;
  }
  function watchShelving(why, targets) {
    const want = new Set((Array.isArray(targets) ? targets : [targets]).map((target) => typeof target === "string" && target.startsWith("#") ? keyOfHash(target) : target).filter((target) => typeof target === "string" && target.includes(":")));
    if (!want.size) { pageLog(`undo list: ${why} named no chat; nothing noted`); return; }
    const was = shelvedNow();
    if (!was) return;
    const action = ++undoSeq, until = Date.now() + 4000, joined = new Set();
    let lastSeen = Date.now();
    const tick = () => {
      if (S.stopped) return;
      const now = shelvedNow();
      if (now) for (const key of [...want]) {
        const found = now.get(key), before = was.get(key);
        if (!found || (before && before.k === found.k)) continue;
        want.delete(key);
        noteShelved(found.t.environmentId, found.t.id, found.t.title, found.k, action);
        pageLog(`undo list: ${found.k} of ${found.t.id} noted (${why})`);
      }
      let fresh = false;
      if (now) for (const [key, f] of now) if (f.k === "settle" && was.get(key)?.k !== "settle" && !joined.has(key)) { joined.add(key); lastSeen = Date.now(); if (listSettled(f.t)) fresh = true; }
      if (fresh) console.debug("__t3f-refresh-history");
      if (Date.now() < until && (want.size || Date.now() - lastSeen < 800)) later(tick, 150);
    };
    later(tick, 150);
  }
  const editable = (t) => !!(t && t.nodeType === 1 && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')));
  const onUndoKey = (e) => {
    if (!e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.repeat) return;
    if (e.shiftKey) { if (e.code === "KeyS" || String(e.key || "").toLowerCase() === "s") watchShelving("Ctrl+Shift+S", location.hash); return; }
    if (e.code !== "KeyZ" && String(e.key || "").toLowerCase() !== "z") return;
    if (!undoList.length) return;
    S.ownAt = 0;
    const before = newestAction();
    if (e.defaultPrevented) { afterT3Undo(before); return; }
    if (editable(e.target) || editable(document.activeElement)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [data-slot="menu-popup"][data-open]')) return;
    later(() => { if (S.stopped) return; if (e.defaultPrevented) afterT3Undo(before); else undoLast(); }, 0);
  };
  const snoozeWatch = new Set();
  function watchSnooze(env, id, title, trig) {
    if (snoozeWatch.has(id)) return;
    snoozeWatch.add(id);
    let n = 0, closedAt = 0;
    const tick = () => {
      if (S.stopped || ++n > 400) { snoozeWatch.delete(id); return; }
      if (!closedAt) { if (trig && trig.isConnected && trig.getAttribute("aria-expanded") === "true") { later(tick, 150); return; } closedAt = n; }
      S.ownAt = 0;
      const th = recordOf(env, id);
      if (th && snoozedNow(th, Date.now())) { snoozeWatch.delete(id); noteShelved(env, id, title || th.title, "snooze", ++undoSeq); return; }
      if (n - closedAt < 20) later(tick, 150); else snoozeWatch.delete(id);
    };
    later(tick, 300);
  }
  const onT3RowAct = (e) => {
    if (e.type === "pointerdown" && !e.target?.closest?.('[data-slot="menu-popup"], [role="menu"]')) {
      S.menuKeys = [];
      if (e.target?.closest?.('button[aria-haspopup="menu"], [data-slot="menu-trigger"]')) onMenuOpen(e);
    }
    if (e.type === "pointerdown" && e.button !== 0) return;
    if (e.type === "click" && e.target && e.target.closest && e.target.closest('[role="menuitem"], [role="menuitemradio"]')) { watchShelving("a menu item", S.menuKeys); return; }
    const b = e.target && e.target.closest && e.target.closest("button");
    if (!b || b.classList.contains("t3f-act")) return;
    const li = b.closest("li[data-thread-item]");
    if (!li) return;
    const key = li.getAttribute("data-thread-item") || "", i = key.indexOf(":");
    if (i < 0) return;
    const env = key.slice(0, i), id = key.slice(i + 1), r = rowOf(li) || li;
    const titleOf = () => { const th = recordOf(env, id); return (th && th.title) || ((r.querySelector("[data-thread-title], span.truncate") || r).textContent || "").trim(); };
    if (e.type === "click" && b === realAct(r, "settle")) watchShelving("the tick", [`${env}:${id}`]);
    else if (b === realAct(r, "snooze")) watchSnooze(env, id, titleOf(), b);
  };

  return { undoList, stillShelved, newestAction, undoLast, afterT3Undo, watchShelving, onUndoKey, onT3RowAct };
});
