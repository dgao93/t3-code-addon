"use strict";
const t3db = require("../../t3db.cjs");

module.exports = (core) => {
  const { state, GEN, log, alive, call, toast, sleep, js, hashOf, isChatRoute, paneOnScreen, savedIdentity, holdDrop, askNow,
    stillAsked, threadLive, makePane, removePane, warmSpares, takePane, retire } = core;
  const { holderOf, focusHolder, paneHash, focusWhenShown, focusPaneOf, splitAfter, goPage, roomForAnother, layout, syncDim,
    equalize, noteMainChat } = core.later;

  function recentArchive(route, at) {
    const ref = savedIdentity(route);
    if (!ref) return null;
    try {
      if (ref.env !== t3db.localEnv()) return null;
      const row = t3db.get("select archived_at from orchestration_v2_projection_threads where thread_id = ? and deleted_at is null", ref.id);
      if (!/(Z|[+-]\d\d:\d\d)$/i.test(row?.archived_at)) return null;
      const stamp = Date.parse(row.archived_at);
      return stamp >= at - 4000 && stamp <= Date.now() ? row.archived_at : null;
    } catch { return null; }
  }
  function archiveNavigation(p, wc) {
    const hash = hashOf(wc), at = Date.now(), prev = p.archiveCheck;
    p.archiveCheck = null;
    if (p.want || p.spare || p.popout || p.newChatPending || !p.ready || state.panes.length < 2 ||
        !state.panes.includes(p) || !hash.startsWith("#/draft/") || !isChatRoute(hash)) return;
    const prior = prev && prev.use === p.use && at - prev.at < 500 ? prev : null;
    const route = prior?.route || p.lastChat;
    const ref = savedIdentity(route);
    if (!ref) return;
    const stamp = prior?.stamp || recentArchive(route, prior?.at ?? at);
    if (ref.env !== t3db.localEnv()) return;
    if (stamp) p.boot = null;
    const existing = holderOf(hash,p);
    const original = existing?.pane || existing?.popout?.pane;
    const check = p.archiveCheck = {route, stamp, at:prior?.at ?? at, use:p.use, hash, original, originalUse:original?.use};
    if (state.focused === p && !state.hidden && !state.dialog && !state.hold && !state.drag && !state.paneDrag &&
        existing?.pane && original.ready && !original.want && hashOf(original.view.webContents) === hash &&
        state.win?.isFocused() && paneOnScreen(original)) focusPaneOf(original);
    closeArchiveDraft(p, wc, check).then(reason => {
      if (reason && p.archiveCheck === check) log("archive: kept pane, " + reason);
    }).catch(() => log("archive: kept pane after check failed"))
      .finally(() => { if (p.archiveCheck === check) p.archiveCheck = null; });
  }
  function inspectArchiveDraft(generation, hash, at, duplicate) {
    const api = window.__t3split;
    if (!api && duplicate && location.hash === hash) return "loading";
    if (api?.gen !== generation || location.hash !== hash || api.draftVisitTouched || api.draftTouchedAt >= at - 100) return "stop";
    if (duplicate) return "duplicate";
    if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return "loading";
    return api.archiveDraftStatus?.(decodeURIComponent(hash.split(/[/?]/)[2]));
  }
  async function closeArchiveDraft(p, wc, c) {
    const deadline = c.at + 3000;
    const duplicateDeadline = c.at + 60000;
    const duplicateWait = 450, returnWait = 2000;
    const valid = () => !core.disposed && p.archiveCheck === c &&
      p.use === c.use && !p.popout && !p.spare && p.ready && !p.newChatPending && !p.want &&
      state.panes.length > 1 && state.panes.includes(p) && alive(wc) && hashOf(wc) === c.hash;
    const twinStillOpen = () => {
      const other = c.original;
      if (!other || other.use !== c.originalUse || !other.ready || other.want || other.newChatPending ||
          !alive(other.view?.webContents) || hashOf(other.view.webContents) !== c.hash) return false;
      const current = holderOf(c.hash,p);
      return (current?.pane || current?.popout?.pane) === other;
    };
    let blank = false;
    while (valid() && Date.now() < duplicateDeadline && (Date.now() < deadline || twinStillOpen())) {
      await sleep(Date.now() >= deadline ? 1000 : state.hidden && c.original ? 400 : 160);
      if (!valid()) break;
      if (Date.now() >= duplicateDeadline) break;
      const duplicate = twinStillOpen();
      if (Date.now() >= deadline && !duplicate) break;
      if (state.hidden || state.dialog) { blank = false; continue; }
      if (!c.stamp) {
        c.stamp = recentArchive(c.route, c.at);
        if (!c.stamp) {
          if (Date.now() - c.at < (duplicate ? duplicateWait : returnWait)) continue;
          const twin = holderOf(c.hash,p);
          if (!twin || !twinStillOpen()) return "no recent archive confirmed";
        }
        if (c.stamp) p.boot = null;
      }
      if (p.archiveInputAt >= Date.parse(c.stamp)) return "input after archive";
      const result = await js(wc, `(${inspectArchiveDraft.toString()})(...${JSON.stringify([GEN,c.hash,c.at,duplicate])})`,
        duplicate ? Math.max(1,duplicateDeadline-Date.now()) : 400);
      if (!valid() || Date.now() >= duplicateDeadline) break;
      if (!duplicate && Date.now() >= deadline) break;
      if (state.hidden || state.dialog) { blank = false; continue; }
      if (result === "stop") return "input or navigation";
      if (!result || result === "loading") { blank = false; continue; }
      if (result === "duplicate") {
        if (!twinStillOpen()) return "original draft view changed";
        if (state.drag || state.paneDrag || state.hold || state.panes.some(q => q.newChatPending) ||
            (state.panes.length === 2 && state.panes.some(q => !q.ready || q.want))) continue;
        const twin = holderOf(c.hash,p);
        const transfer = state.win?.isFocused() && (state.focused === p || wc.isFocused?.());
        if (!c.stamp && threadLive(savedIdentity(c.route).id) === true && !holderOf(c.route,p)) {
          if (Date.now() - c.at < returnWait) continue;
          p.want = c.route;
          call(wc, `location.replace(${JSON.stringify(c.route)})`);
          if (transfer) focusHolder(twin);
          return "duplicate draft, original chat live";
        }
        if (state.focused === p) state.focused = twin.pane || state.panes.find(q => q !== p);
        closePane(p,true,{duplicate:true});
        if (transfer && !state.hidden && !state.dialog) focusHolder(twin);
        log("archive: kept the existing draft and closed its duplicate view");
        return;
      }
      if (!c.stamp || result === "edited") return "no confirmed empty replacement";
      if (blank && result === "blank") {
        if (state.drag || state.paneDrag || state.hold || state.panes.some(q => q.newChatPending) ||
            (state.panes.length === 2 && state.panes.some(q => !q.ready || q.want)) ||
            recentArchive(c.route, c.at) !== c.stamp) return "layout busy or archive changed";
        const i = state.panes.indexOf(p);
        const twin = holderOf(c.hash,p);
        if (state.focused === p) state.focused = twin?.pane || state.panes[i-1] || state.panes[i+1];
        closePane(p, true);
        log("archive: closed empty replacement in slot " + (i+1));
        return;
      }
      blank = result === "blank";
    }
    return Date.now() >= duplicateDeadline ? "duplicate check timed out after 60 seconds" : "pane changed or verification timed out";
  }

  function foldLast(keep = false) {
    const last = state.panes.length === 1 && state.panes[0];
    if (!last) return false;
    if (keep || (last.ready && !last.broken && !last.newChatPending)) {
      state.focused = last;
      return false;
    }
    state.panes.pop();
    const hash = paneHash(last);
    noteMainChat(hash);
    goPage(state.win.webContents, hash);
    retire(last);
    state.hidden = !!state.dialog;
    return true;
  }
  function closePane(pane, keepSurvivor = false, {duplicate = false} = {}) {
    const i = state.panes.indexOf(pane), use = pane.use;
    if (i < 0) return;
    state.panes.splice(i, 1);
    if (!state.panes.length) {
      const hash = paneHash(pane);
      noteMainChat(hash);
      goPage(state.win.webContents, hash);
      state.hidden = !!state.dialog;
    }
    if (foldLast(keepSurvivor)) {
      retire(pane);
      layout();
      warmSpares();
      log("back to one chat");
    } else {
      if (duplicate) {
        pane.archiveCheck = null;
        pane.use++;
        removePane(pane);
        warmSpares();
      } else retire(pane);
      equalize();
      layout();
    }
    if (state.hold) holdDrop(pane, use, "the new chat's pane was closed");
  }
  function userClosePane(p) {
    let hint;
    if (p?.ready && !p.spare && !p.popout && !p.newChatPending && state.panes.includes(p) &&
        state.panes.length > 1 && alive(p.view.webContents)) {
      const hash = hashOf(p.view.webContents), match = /^#\/draft\/([a-zA-Z0-9_-]+)$/.exec(hash);
      if (match && (!p.want || p.want === hash) && !holderOf(hash,p)) {
        const id = match[1];
        const hints = state.closedDrafts;
        hints.delete(id);
        hint = {hash,at:Date.now(),source:new WeakRef(p.view.webContents)};
        hints.set(id,hint);
        if (hints.size > 32) for (const [old, h] of hints) if (!h.text) { hints.delete(old); break; }
      }
    }
    closePane(p);
    if (hint) hint.use = p.use;
    syncDim();
  }
  async function reopenSavedDraft(id,at) {
    const hint = state.closedDrafts.get(id);
    if (!hint?.hash || hint.at !== at || hint.opening || core.disposed || state.dialog || state.hidden) return;
    const w = state.win, ask = askNow(), hash = hint.hash;
    if (!w || w.isDestroyed() || !alive(w.webContents)) return;
    const existing = holderOf(hash);
    if (existing) { focusHolder(existing); return hash; }
    hint.opening = true;
    try {
      const ok = await js(w.webContents,`window.__t3forkTree?.canReopenDraft?.(${JSON.stringify(id)},${at})`,1200,false);
      if (core.disposed || state.win !== w || w.isDestroyed() || state.hidden || state.dialog ||
          state.closedDrafts.get(id) !== hint || !stillAsked(ask)) return;
      if (ok !== true) { toast("This saved draft is no longer available here."); return; }
      const twin = holderOf(hash);
      if (twin) { focusHolder(twin); return hash; }
      if (!roomForAnother() || (!state.panes.length && !isChatRoute(hashOf(w.webContents)))) {
        toast("Make room for another pane to open this draft."); return;
      }
      const wc = hint.source.deref();
      const original = wc && state.spares.find(q=>q.view.webContents === wc);
      const same = wc && alive(wc) && hashOf(wc) === hash;
      const closing = wc && globalThis.__t3splitClosing?.some(entry => (entry.wc || entry) === wc && !wc.isDestroyed());
      if (closing || (same && (!original || original.use !== hint.use)) ||
          state.spares.some(q=>q!==original && alive(q.view.webContents) && hashOf(q.view.webContents)===hash)) {
        toast("The original draft is still closing. Try again in a moment."); return;
      }
      const pane = same ? takePane(hash,original) : makePane(hash);
      if (!pane) { toast("The draft is still loading. Try again in a moment."); return; }
      splitAfter(state.panes.length - 1,hash,pane,ask);
      focusWhenShown(pane);
    } finally { delete hint.opening; }
  }
  function closeAll() { for (const p of state.panes.splice(0)) removePane(p); }

  return { recentArchive, archiveNavigation, foldLast, closePane, userClosePane, reopenSavedDraft, closeAll };
};
