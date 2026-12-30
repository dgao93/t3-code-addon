
part("sidebar/tabs", (use) => (S) => {
  const W = window;
  const t3 = use("t3");
  const TAB = { scheduled: "tabScheduled", scratch: "tabScratch", archive: "tabArchive" };
  const hasTab = (mode) => !TAB[mode] || use("options").isOn(W.__t3split?.options, TAB[mode]);
  const { queue, isScratchKey, rowOf, scheduledHere, setAttr, folderBtn, folderList, secKey, isTail, timestamp,
    updateFade, leaveArchive, showArchive, holdEscape, ATTN, needsReply, queueEntries } = S;

  let queueSignature = "";
  const tabScroll = new Map(), scratchMarks = new Set(), scratchDrafts = new Set();
  let firstSettled = true, expandScratch = false;
  const needWords = list => list.length === 1 ? "1 chat needs you" : list.length + " chats need you";
  function waitingByTab() {
    const found = { projects: [], scheduled: [], scratch: [] };
    for (const entry of queueEntries()) {
      if (!needsReply(entry.kind)) continue;
      const row = entry.scratch && document.querySelector(`li[data-thread-item="${CSS.escape(entry.env + ":" + entry.id)}"]`);
      const standalone = entry.scratch && !S.homeIds.has(entry.id) && (!row || row.hasAttribute("data-t3q-scratch"));
      const run = scheduledHere(entry.id) || (W.__t3ScheduledSidebar?.ready() && W.__t3ScheduledSidebar.runs.has(entry.id) && !S.homeIds.has(entry.id));
      const tab = run ? "scheduled" : standalone ? "scratch" : "projects";
      found[hasTab(tab) ? tab : "projects"].push(entry);
    }
    return found;
  }
  function sortScratch(seq, info) {
    const start = seq.findIndex(li => isScratchKey(secKey(li)));
    if (start < 0 || !Array.isArray(S.queueSnapshot)) return;
    const dates = new Map(S.queueSnapshot.map(r => [r.env + ":" + r.id, Math.max(timestamp(r.completed), timestamp(r.started), timestamp(r.made))]));
    const blocks = [];
    let end = start + 1, group = null;
    for (; end < seq.length; end++) {
      const li = seq[end];
      if (secKey(li) || isTail(li) || li.classList.contains("t3ph")) break;
      const row = rowOf(li), key = row?.dataset.sidebarRow || "";
      if (key.endsWith(":more") && isScratchKey(row?.dataset.sidebarParent)) break;
      const thread = li.hasAttribute("data-thread-item");
      const grouped = group && row?.dataset.sidebarParent === group;
      if (key.startsWith("group:")) group = key;
      else if (!grouped) group = null;
      if (!blocks.length || (thread && !grouped && !info.get(li)?.d) || key.startsWith("group:")) {
        blocks.push({ rows: [], at: 0 });
      }
      const block = blocks.at(-1);
      block.rows.push(li);
      block.at = Math.max(block.at, dates.get(li.dataset.threadItem) || 0);
    }
    blocks.sort((a,b) => b.at - a.at);
    seq.splice(start + 1, end - start - 1, ...blocks.flatMap(block => block.rows));
  }
  function clearTabs() {
    for (const row of scratchDrafts) row.removeAttribute("data-t3q-draft");
    scratchDrafts.clear();
    S.queuePanel?.parentElement?.removeAttribute("data-t3q-view");
    S.queuePanel?.parentElement?.removeAttribute("data-t3q-with");
    for (const row of scratchMarks) row.removeAttribute("data-t3q-scratch");
    scratchMarks.clear();
  }
  function markTabs(list) {
    const drafts = new Set();
    for (const el of list.querySelectorAll('[data-testid="sidebar-draft-row"]')) {
      const li = el.closest("li");
      if (li?.parentElement !== list) continue;
      if (t3.above(el, ({ memoizedProps }) => {
        const {project,session,draftId} = memoizedProps || {};
        if (!session || !draftId) return undefined;
        return project?.isScratch === true && project.id === session.projectId &&
          project.environmentId === session.environmentId && !session.promotedTo;
      }, 10)) drafts.add(li);
    }
    for (const row of scratchDrafts) if (!drafts.has(row)) {
      row.removeAttribute("data-t3q-draft"); scratchDrafts.delete(row);
    }
    for (const row of drafts) { setAttr(row,"data-t3q-draft",""); scratchDrafts.add(row); }
    const next = new Set();
    let inside = false, head = null, more = null;
    for (const li of list.children) {
      const key = secKey(li);
      if (key || isTail(li)) inside = isScratchKey(key);
      if (!inside || li === S.queuePanel) continue;
      if (key) head = folderBtn(li);
      next.add(li);
      const button = li.querySelector('button[data-sidebar-row$=":more"]');
      if (button && isScratchKey(button.dataset.sidebarParent)) more = button;
    }
    for (const li of scratchMarks) if (!next.has(li)) {
      li.removeAttribute("data-t3q-scratch");
      scratchMarks.delete(li);
    }
    for (const li of next) {
      setAttr(li, "data-t3q-scratch", "");
      scratchMarks.add(li);
    }
    setAttr(list, "data-t3q-view", S.queueMode);
    setAttr(list, "data-t3q-with", ["scheduled", "scratch"].filter((mode) => !hasTab(mode)).join(" ") || null);
    if (firstSettled) {
      const shelf = list.querySelector('button[data-sidebar-row="shelf:settled"][data-testid="sidebar-settled-shelf-toggle"]');
      if (shelf) {
        firstSettled = false;
        if (shelf.getAttribute("aria-expanded") === "true" && !list.querySelector('[data-sidebar-section="settled"] [aria-current="page"]')) shelf.click();
      }
    }
    if (S.queueMode === "scratch" && expandScratch && head) {
      if (head.getAttribute("aria-expanded") === "false") {
        if (expandScratch === "start") { expandScratch = "opening"; head.click(); }
      } else {
        expandScratch = false;
        if (more && /^show\s+[\d,]+\s+more$/i.test(more.textContent.trim())) more.click();
      }
    }
    return !!head || drafts.size > 0;
  }
  function chooseQueue(mode) {
    if (mode === S.queueMode || S.dragging || S.renaming) return;
    tabScroll.set(S.queueMode, S.sidebarViewport?.scrollTop || 0);
    if (S.queueMode === "archive") leaveArchive();
    S.queueMode = mode;
    if (W.__t3ClosedDrafts?.length) S.scheduleShelfRead();
    expandScratch = mode === "scratch" ? "start" : false;
    drawQueue();
    queue();
    if (S.sidebarViewport && mode!=="archive") S.sidebarViewport.scrollTop = tabScroll.get(mode) || 0;
    updateFade();
  }
  function makeQueue() {
    const panel = document.createElement("li");
    panel.className = "t3q";
    panel.setAttribute("data-keybinding-capture", "");
    const filters = document.createElement("div");
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "Filter chats");
    for (const [mode, label, hint] of [
      ["projects", "Projects", "Pinned chats and project folders"],
      ["scheduled", "Scheduled", "Scheduled tasks and their runs"],
      ["scratch", "No Project", "Standalone chats, newest activity first"],
      ["archive", "Archive", "Search and restore archived chats on this computer"]
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.mode = mode;
      button.title = hint;
      button.textContent = label;
      button._words = [label, hint];
      if (mode !== "archive") button.append(document.createElement("span"));
      button.addEventListener("click", () => chooseQueue(mode));
      filters.append(button);
    }
    const gear = document.createElement("button");
    gear.type = "button";
    gear.className = "t3q-gear";
    gear.title = "Add-on settings";
    gear.setAttribute("aria-label", "Add-on settings");
    gear.setAttribute("aria-haspopup", "dialog");
    gear.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>';
    gear.addEventListener("click", () => S.openSettings(gear));
    filters.append(gear);
    const results = document.createElement("div");
    results.className = "t3q-list";
    panel.append(filters, results);
    for (const name of ["pointerdown","mousedown","dblclick","contextmenu"]) panel.addEventListener(name, event => event.stopPropagation());
    panel.addEventListener("keydown", event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) return;
      if (event.key === "Escape" && S.queueMode !== "projects") {
        event.preventDefault();
        event.stopPropagation();
        holdEscape();
        chooseQueue("projects");
        filters.firstElementChild.focus({ preventScroll: true });
      } else if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) {
        const tabs = [...filters.children].filter((tab) => !tab.hidden);
        const tab = tabs.indexOf(event.target);
        const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
        if (horizontal && tab < 0) return;
        const navigable = horizontal ? [] : S.queueMode === "archive" ? [...results.querySelectorAll("input,button:not(:disabled)")] :
          [...panel.parentElement.querySelectorAll(S.ROWLIKE)].filter(el => el.getClientRects().length && !el.closest("[inert]"))
            .sort((a,b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
        const options = horizontal ? tabs : [filters.querySelector('[aria-pressed="true"]'), ...navigable];
        const start = !horizontal && tab >= 0 ? 0 : options.indexOf(event.target);
        const next = options[start + (event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1)];
        if (next) { event.preventDefault(); event.stopPropagation(); (next.querySelector(".t3s-open") || next).focus(); }
      }
    });
    return panel;
  }
  function showScheduled(results, tasks) {
    let add = results.querySelector(".t3q-new");
    if (!add) {
      add = document.createElement("button");
      add.type = "button"; add.className = "t3q-new"; add.textContent = "New scheduled task";
      add.addEventListener("click", () => { location.hash = "#/settings/scheduled-tasks"; });
      results.replaceChildren(add);
    }
    let note = results.querySelector(".t3q-caption");
    if (tasks && !W.__t3ScheduledSidebar?.unread) { note?.remove(); return; }
    if (!note) { note = document.createElement("div"); note.className = "t3q-caption"; results.append(note); }
    note.textContent = W.__t3ScheduledSidebar?.unread ? "Scheduled tasks cannot be read" : W.__t3ScheduledSidebar?.loaded ? "No scheduled tasks" : "Loading scheduled tasks";
  }
  function drawQueue() {
    const list = folderList();
    S.loneSettings(!list);
    if (!list || S.dragging) return;
    if (!hasTab(S.queueMode)) { chooseQueue("projects"); return; }
    if (!S.queuePanel) S.queuePanel = makeQueue();
    if (S.queuePanel.parentElement !== list) {
      clearTabs();
      list.prepend(S.queuePanel);
    }
    const recovered = S.drawClosedDrafts(list);
    const hasScratch = markTabs(list) || recovered;
    const filters = S.queuePanel.firstElementChild;
    const results = S.queuePanel.lastElementChild;
    const waiting = waitingByTab();
    const unavailable = S.queueError || S.queueSnapshot == null;
    const tasks = S.queueMode === "scheduled" && !!W.__t3ScheduledSidebar?.ready();
    const yellow = list => list.length ? [ATTN.attention[0], needWords(list),
      ": " + list.slice().sort((a, b) => timestamp(a.at) - timestamp(b.at)).slice(0, 3).map(entry => entry.title).join(", ") + (list.length > 3 ? " and more" : "")] : null;
    const dots = {
      projects: yellow(waiting.projects) || (unavailable ? ["t3q-unknown", "chat status unavailable"] : null),
      scratch: yellow(waiting.scratch),
      scheduled: yellow(waiting.scheduled) || (W.__t3ScheduledSidebar?.unread ? ["t3q-unknown", "status unavailable"] : W.__t3ScheduledSidebar?.mood) || null
    };
    const signature = JSON.stringify([S.queueMode, hasScratch, tasks, dots, !!W.__t3ScheduledSidebar?.loaded, !!W.__t3ScheduledSidebar?.unread, Object.keys(TAB).filter(hasTab)]);
    if (signature === queueSignature) return;
    queueSignature = signature;
    for (const button of filters.children) {
      const mode = button.dataset.mode;
      if (!mode) continue;
      button.hidden = !hasTab(mode);
      button.setAttribute("aria-pressed", String(S.queueMode === mode));
      if (mode === "archive") continue;
      const dot = dots[mode], [name, hint] = button._words;
      setAttr(button.lastElementChild, "class", dot && dot[0]);
      setAttr(button, "aria-label", name + (dot ? ", " + dot[1] : ""));
      setAttr(button, "title", hint + (dot ? " \u00b7 " + dot[1] + (dot[2] || "") : ""));
    }
    if (S.queueMode === "archive") { showArchive(results); return; }
    if (S.queueMode === "scheduled") { showScheduled(results, tasks); return; }
    results.replaceChildren();
    if (S.queueMode === "projects" || hasScratch) return;
    const heading = document.createElement("div");
    heading.className = "t3q-caption";
    heading.textContent = "No standalone chats";
    results.append(heading);
  }

  return { tabScroll, sortScratch, clearTabs, chooseQueue, drawQueue };
});
