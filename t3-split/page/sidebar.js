
part("sidebar", (use) => function mountForkTree(token, initial, initialShut, initialHome, initialRuns, initialHidden, newThreadFn, initialQueue, initialHistory = null, initialWorkers = [], initialEnv = null, undo = null) {
  const W = window;
  if (W.__t3forkTree) { try { W.__t3forkTree.stop(); } catch {} }
  const { scope } = use("kernel"), { keep, close, listen, later, drop: dropTimer, nextFrame, every, watch, share, replace } = scope(undo, "sidebar");
  const S = use("sidebar/store")({ token, newThreadFn, later, dropTimer, nextFrame, forks: initial, shut: initialShut, home: initialHome, runs: initialRuns, queue: initialQueue, history: initialHistory, workers: initialWorkers, env: initialEnv });
  keep(() => { S.stopped = true; });
  Object.assign(S, use("sidebar/rows")(S));
  Object.assign(S, use("sidebar/records")(S));
  Object.assign(S, use("sidebar/viewport")(S));
  Object.assign(S, use("sidebar/archive")(S));
  Object.assign(S, use("sidebar/tips")(S));
  Object.assign(S, use("sidebar/menus")(S));
  Object.assign(S, use("sidebar/status")(S));
  Object.assign(S, use("sidebar/tabs")(S));
  Object.assign(S, use("sidebar/workers")(S));
  Object.assign(S, use("sidebar/order")(S));
  Object.assign(S, use("sidebar/settled")(S));
  Object.assign(S, use("sidebar/undo")(S));
  Object.assign(S, use("sidebar/actions")(S));
  Object.assign(S, use("sidebar/sections")(S));
  Object.assign(S, use("sidebar/plus")(S));
  Object.assign(S, use("sidebar/drafts")(S));
  Object.assign(S, use("sidebar/clicks")(S));
  Object.assign(S, use("sidebar/moves")(S));
  Object.assign(S, use("sidebar/drag")(S));
  Object.assign(S, use("sidebar/restore")(S));
  Object.assign(S, use("sidebar/tree")(S));
  Object.assign(S, use("sidebar/settings")(S));
  S.setHiddenList(Array.isArray(initialHidden) ? initialHidden : []);
  listen(W, "storage", S.shelfChanged);
  share(W, "__t3SidebarKind", S.sidebarKind);
  share(W, "__t3ChatWaits", S.chatWaits);
  watch(S.tipMo, document.body, { childList: true });
  for (const n of document.body.children) S.watchPortal(n);
  keep(() => { if (S.raf) cancelAnimationFrame(S.raf); clearTimeout(S.rafTimer); });
  replace(Element.prototype, "animate", S.noSlide, S.ORIG_ANIMATE);
  const mo = new MutationObserver(recs => {
    let changed = false;
    for (const rec of recs) {
      if (rec.attributeName === "aria-describedby") S.checkDescribedTip(rec.target);
      else if (!changed && S.inSidebar(rec.target)) changed = true;
    }
    if (changed) S.queue();
  });
  watch(mo, document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-label", "aria-expanded", "aria-describedby","data-sidebar-section","data-thread-item"], characterData: true });
  let healthAttempts = 0;
  function checkSidebar() {
    if (S.stopped || S.health === "ready") return;
    const missing = [];
    try {
      if (!S.folderList()) {
        missing.push("project list");
      } else {
        const own = S.sidebarOwn();
        if (S.home.length && !document.querySelector(".t3f-home")) missing.push("sections");
        if (!document.querySelector(".t3s-sched")) missing.push("Scheduled");
        if (!own.map || typeof own.setGroup !== "function") missing.push("move");
        if (!own.byKey || !own.all) missing.push("records");
        for (const action of ["settle", "unsettle", "wake"]) {
          if (typeof S.fnFor(action) !== "function") missing.push(action);
        }
        if (typeof newThreadFn() !== "function") missing.push("new chat");
      }
    } catch (error) {
      missing.push("inspection: " + String(error.message || error).slice(0, 100));
    }
    healthAttempts++;
    if (missing.length && healthAttempts < 3) return;
    const result = missing.length ? missing.join(", ") : "ready";
    if (S.health !== result) {
      S.health = result;
      for (const button of document.querySelectorAll(".t3f-home .t3f-plus")) button.disabled = missing.includes("new chat");
      S.pageLog(missing.length ? "PROBLEM: sidebar checks missing: " + result : "sidebar checks ready: sections, Scheduled, records, moves and chat actions");
    }
  }
  let nextProbe = 0;
  const probesFrom = Date.now();
  every(() => {
    S.queue();
    if (S.health !== "ready" && Date.now() >= nextProbe) {
      checkSidebar();
      if (S.health) nextProbe = Date.now() + (Date.now() - probesFrom < 60000 ? 0 : 30000);
    }
  }, 2000);
  W.addEventListener("click", S.guardClick, true);
  keep(() => {
    if (!S.eatClicks) { W.removeEventListener("click", S.guardClick, true); return; }
    const fin = () => { W.removeEventListener("click", S.guardClick, true); W.removeEventListener("pointerup", lateUp, true); W.removeEventListener("pointerdown", lateUp, true); W.removeEventListener("pointermove", lateMove, true); clearTimeout(cap); };
    const lateUp = () => setTimeout(fin, 0);
    const lateMove = (ev) => { if (ev.buttons === 0) fin(); };
    W.addEventListener("pointerup", lateUp, true); W.addEventListener("pointerdown", lateUp, true); W.addEventListener("pointermove", lateMove, true);
    const cap = setTimeout(fin, 60000);
  });
  listen(W, "click", S.onFolderPlus, true);
  for (const ev of S.SWALLOW) listen(W, ev, S.swallow, true);
  listen(W, "click", S.onClick, true);
  listen(W, "pointerdown", S.onDown, true);
  listen(W, "click", S.onHead, true);
  listen(W, "keydown", S.onKey, true);
  listen(W, "keydown", S.onUndoKey, true);
  listen(W, "click", S.onT3RowAct, true); listen(W, "pointerdown", S.onT3RowAct, true); listen(W, "contextmenu", S.onMenuOpen, true);
  listen(W, "pointerdown", S.onDragDown, true);
  listen(W, "wheel", S.tipOff, true);
  listen(W, "contextmenu", S.onShelfMenu);
  listen(W, "keydown", S.onArrow, true);
  const onFocusPane = () => { S.homeSig = ""; S.queue(); };
  listen(W, "t3split-focus", onFocusPane);
  listen(W, "t3s-scheduled", S.queue);
  listen(W, "pointerdown", S.onHomeDown, true); listen(W, "pointerup", S.onHomeUp, true); listen(W, "pointercancel", S.onHomeUp, true); listen(W, "blur", S.onHomeUp);
  S.queue();
  W.__t3forkTree = {
    token,
    archiveReply: S.archiveReply,
    canReopenDraft: S.canReopenDraft,
    update(m, h, r, p, snapshot, history, workers, env) {
      if (env && env !== S.hereEnv) { S.hereEnv = env; S.homeSig = ""; S.queue(); }
      if (Array.isArray(workers) && JSON.stringify(workers) !== JSON.stringify(S.workerRows)) {
        S.workerRows = workers;
        S.queue();
      }
      if (history != null) { S.historyData = history; S.queue(); }
      if (snapshot !== undefined && JSON.stringify(snapshot) !== JSON.stringify(S.queueSnapshot)) {
        S.queueSnapshot = snapshot;
        S.queue();
      }
      if (m) { const s = JSON.stringify(m); if (s !== JSON.stringify(S.forks)) { S.forks = m; S.queue(); } }
      if (Array.isArray(p) && JSON.stringify(p) !== S.hideSent) { S.setHiddenList(p); S.queue(); }
      if (Array.isArray(h) && JSON.stringify(h) !== JSON.stringify(S.rawHome)) { S.rawHome = h; S.setHome(h); S.queue(); }
      else if (S.moved.size) { S.setHome(S.rawHome); S.queue(); }
      if (Array.isArray(r) && JSON.stringify(r) !== JSON.stringify([...S.runs])) { S.runs = new Set(r); S.queue(); }
      return [...S.shut];
    },
    shutList: () => [...S.shut],
    menuChat: () => S.menuKeys.length === 1 && Date.now() - S.menuAt < 1500 ? S.menuKeys[0] : null,
    scheduledMenu(key, title, event) {
      const separator = key.indexOf(":");
      if (S.stopped || separator < 1 || !key.slice(separator + 1)) return;
      S.menuFor({ env: key.slice(0, separator), id: key.slice(separator + 1), title }, event);
    },
    health: () => S.health,
    restoreReady(keys) {
      if (S.stopped || !Array.isArray(keys) || !keys.length) return false;
      S.ownAt = 0;
      const {byKey, map} = S.sidebarOwn();
      return keys.some(key => {
        const rec = byKey?.get(key) || map?.get(key);
        return !!rec && !rec.deletedAt && !rec.archivedAt;
      });
    },
    undoSettle: () => S.undoLast(),
    t3Undid: () => { S.ownAt = 0; S.afterT3Undo(S.newestAction()); },
    watchShelving: (why, hash) => S.watchShelving(String(why || "a chat pane"), typeof hash === "string" ? hash : ""),
    undoList: () => S.undoList.map((u) => ({ kind: u.kind, title: u.title, at: new Date(u.at).toISOString(), still: (S.ownAt = 0, S.stillShelved(u)) })),
    dropPlan: S.dropPlan,
    moreLimitForCheck(n) { S.MORE_LIMIT = Number.isInteger(n) && n > 0 ? n : 6; S.homeSig = ""; S.drawHome(); return S.MORE_LIMIT; },
    sections() { const ul = S.folderList(); return ul ? S.partition([...ul.children].sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0))).secs.map((x) => x.key.slice(0, 60) + " (" + x.els.length + ")") : []; },
    stop: close,
    dump() {
      const out = [];
      for (const ul of S.ordered) {
        const lis = [...ul.children].filter((li) => li.hasAttribute("data-thread-item")).sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0));
        for (const li of lis) out.push(`${li.getAttribute("data-t3f-d") || 0}${li.hasAttribute("data-t3f-merged") ? " (merged into its group)" : ""}${li.hasAttribute("data-t3f-kids") ? (li.hasAttribute("data-t3f-shut") ? " [folded " : " [open ") + li.getAttribute("data-t3f-kids") + "]" : ""}${li.hasAttribute("data-t3f-hide") ? " (hidden)" : ""}${li.hasAttribute("data-t3f-run") ? " (scheduled run, hidden)" : ""} ${(S.rowOf(li) && S.rowOf(li).getAttribute("aria-label")) || S.threadOf(li)}`);
      }
      return out;
    },
  };
  keep(() => { if (W.__t3forkTree && W.__t3forkTree.token === token) delete W.__t3forkTree; });
  const atStop = [
    S.endDrag,
    () => S.clearLanding?.(),
    () => S.closePick(),
    () => { S.closeSettings(); S.loneSettings(false); },
    S.endTyping,
    S.endEscape,
    () => { S.stopped = true; for (const u of S.undoList) delete u.undoing; },
    () => S.bindViewport(null),
    () => S.renderFolderDrafts([], null),
    () => S.clearWorkers(),
    () => S.clearProjectHistory(),
    () => S.clearTabs(),
    () => S.leaveArchive(true),
    S.clearDrafts,
    () => S.queuePanel?.remove(),
    () => { for (const el of document.querySelectorAll("[data-t3f-chat-card]")) el.removeAttribute("data-t3f-chat-card"); },
    S.releaseTips,
    () => { S.hideTip(true); for (const el of document.querySelectorAll("[data-t3f-tip]")) el.remove(); },
    () => S.unanchor(true),
    S.leavePressList,
    S.clearHeads,
    S.clearSections,
    S.clearHomeMarks,
    S.clearRunMarks,
    S.clearHiddenMarks,
    () => { for (const b of S.homeBoxes.values()) b.remove(); S.homeBoxes.clear(); },
    S.clearNames,
    S.clearCounts,
    S.clearProgress,
    S.clearRows,
    S.clearDescriptions,
    S.clearCurrent,
    S.clearOrder,
  ];
  for (const step of atStop.reverse()) keep(step);
});
