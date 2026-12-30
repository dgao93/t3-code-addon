"use strict";
const t3db = require("../../t3db.cjs");

module.exports = (core) => {
  const { state, log, call, hashOf, isChatRoute, isFullPage, isLinkPage, sameChat, mainCovers, setHidden, popoutShowing,
    focusPopout, savedIdentity, blankStartupPage, startupAction, restoreSingleChat, threadLive, recentArchive, focusedPane,
    paneShowing, holderOf, paneHash, focusPaneOf, goPane, queueLayout } = core;

  function openedByT3(previous, hash) {
    const root = !previous || previous === "#" || previous === "#/";
    if (!hash.startsWith("#/draft/") || !root && previous !== state.ownDraft) return false;
    const now = Date.now(), li = state.lastInput;
    if (root && state.panes.some((q) => q.boot && (!q.boot.until || now < q.boot.until))) return true;
    if (!root && now - state.ownDraftAt > 30000) return false;
    return !(li?.from === "main" && !li.passive && now - li.at < 10000);
  }

  function onMainRoute(previous) {
    const hash = hashOf(state.win.webContents);
    const returningFromFullPage = state.mainFullPage;
    state.mainFullPage = isFullPage(hash);
    if (!state.panes.length) { state.archiveReturn = null; state.returnDraftUntil = 0; return; }
    if (state.mainFullPage && !returningFromFullPage) {
      state.archiveReturn = isChatRoute(previous) ? previous : "#/";
      state.returnDraftUntil = 0;
    }
    if (hash === "#/" && Date.now() < state.returnDraftUntil) state.archiveReturn = "#/";
    if (isChatRoute(hash)) {
      const previousChat = state.archiveReturn;
      const explicit = state.chosenDraft?.hash === hash && state.chosenDraft.until >= Date.now();
      state.chosenDraft = null;
      const requested = explicit || isLinkPage(previous) || state.panes.some(q => q.want === hash);
      const returningDraft = hash.startsWith("#/draft/") && (previousChat || Date.now() < state.returnDraftUntil);
      state.archiveReturn = null;
      state.returnDraftUntil = 0;
      const selected = focusedPane();
      if (!requested && (returningDraft || (previousChat && (hash === previousChat ||
          (selected && paneHash(selected) === hash))))) {
        if (returningDraft) {
          state.ignoredArchiveDraft = hash;
          state.ignoredSettingsDraft = hash;
        } else state.returnDraftUntil = Date.now()+2500;
        setHidden(mainCovers());
        return;
      }
      if (hash.startsWith("#/draft/") && !requested) {
        const ref = savedIdentity(previous);
        const chained = !!previous && previous === state.ignoredArchiveDraft;
        const archived = ref && (recentArchive(previous,Date.now()) ||
          (ref.env === t3db.localEnv() && threadLive(ref.id) === false));
        if (chained || archived) {
          if (chained && state.ignoredSettingsDraft === previous) state.ignoredSettingsDraft = hash;
          state.ignoredArchiveDraft = hash;
          if (returningFromFullPage) setHidden(mainCovers());
          return;
        }
      }
      state.ignoredArchiveDraft = null;
      state.ignoredSettingsDraft = null;
      if (!requested && openedByT3(previous, hash)) {
        state.ownDraft = hash;
        state.ownDraftAt = Date.now();
        log(`T3's own page opened ${hash} by itself; the panes keep their chats`);
        setHidden(mainCovers());
        return;
      }
      if (state.ownDraft) state.ownDraft = null;
      const p = selected;
      const open = paneShowing(hash, p);
      const po = open ? null : popoutShowing(hash);
      if (po) focusPopout(po);
      else if (open) focusPaneOf(open);
      else if (!requested && returningFromFullPage && /^#\/draft\//.test(hash)) log("panes kept their chats on returning from Settings to the background draft");
      else if (p && !sameChat(paneHash(p), hash)) {
        if (p.boot) log(`restore: slot ${state.panes.indexOf(p) + 1} gives up its saved chat ${p.boot.target} for ${hash}, which opened on T3's own page`);
        goPane(p, hash);
      }
    }
    setHidden(mainCovers());
  }
  function toggleSidebar() {
    const wc = state.win.webContents;
    try { wc.send("desktop:menu-action", "sidebar.toggle"); } catch {}
    let n = 0;
    const ask = () => wc.executeJavaScript(`window.__t3split ? window.__t3split.sidebarRight() : -1`).then((r) => {
      if (r >= 0 && r !== state.sidebarRight) { state.sidebarRight = r; queueLayout(); }
      if (++n < 12) setTimeout(ask, 80);
    }).catch(() => {});
    setTimeout(ask, 50);
  }

  function noteMainChat(h) {
    if (isChatRoute(h) && !state.popouts.some((r) => !r.gone && !r.docking && sameChat(paneHash(r.pane), h))) state.mainLastChat = h;
  }
  function mainDuplicate(wc) {
    if (state.panes.length) { state.singleWatch = null; return false; }
    const h = hashOf(wc);
    const saved = state.singleWatch;
    if (saved && !sameChat(h,saved.hashes[0])) {
      state.singleWatch = null;
      if (blankStartupPage(h) && Date.now() < saved.singleGuard.until && !startupAction() &&
          !state.dialog && !state.newChatBusy && !state.restoring) {
        restoreSingleChat(saved);
        return true;
      }
    }
    if (!isChatRoute(h)) return false;
    const po = state.popouts.find((r) => !r.gone && !r.docking && sameChat(paneHash(r.pane), h));
    if (!po) { state.mainLastChat = h; return false; }
    const back = state.mainLastChat;
    const to = back && back !== h && !holderOf(back) ? back : "#/";
    call(wc, `location.replace(${JSON.stringify(to)})`);
    log(`duplicate chat: T3's page moved to ${h}, open in a chat window; it went to ${to === "#/" ? "T3's start page" : to}`);
    focusPopout(po);
    return true;
  }

  return { onMainRoute, toggleSidebar, noteMainChat, mainDuplicate };
};
