
part("sidebar/drafts", (use) => (S) => {
  const W = window;
  const { send } = use("kernel");
  const { queue, isScratchKey, historyIds, setAttr, folderBtn, folderList, keyOfHash, folderIds } = S;

  const draftStorageKey = "t3code:composer-drafts:v1";
  const closedRows = new Map();
  let shelfTimer = 0, shelfDue = 0, shelfCheck = 0, shelfPending = true, shelfHints = "", lastRead = 0;
  function readClosedDrafts() {
    const hints = W.__t3ClosedDrafts;
    const env = S.historyData?.env, list = folderList();
    const out = new Map();
    if (!hints?.length) return out;
    if (!env || !list) return null;
    const folder = [...list.children].map(folderBtn).find(b => b && isScratchKey(b.dataset.sidebarRow));
    if (!folder) return null;
    const projects = new Set(historyIds(folder,env));
    if (!projects.size) return null;
    let snapshot;
    try { snapshot = JSON.parse(W.localStorage.getItem(draftStorageKey) || "null"); } catch { return null; }
    if (snapshot?.version !== 9 || !snapshot.state?.draftThreadsByThreadKey || !snapshot.state?.draftsByThreadKey) return null;
    const data = snapshot.state;
    for (const {id,hash,at} of hints) {
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || hash !== "#/draft/"+id || !Number.isFinite(at)) continue;
      const session = data?.draftThreadsByThreadKey?.[id], draft = data?.draftsByThreadKey?.[id];
      if (!session || session.environmentId !== env || !projects.has(session.projectId) ||
          session.promotedTo || session.group || !draft || typeof draft.prompt !== "string") continue;
      const text = draft.prompt.trim().split(/\r?\n/,1)[0].slice(0,80);
      const attached = ["attachments","files","terminalContexts","previewAnnotations","reviewComments",
        "threadContexts","environmentContexts"].some(key => Array.isArray(draft[key]) && draft[key].length);
      if (text || attached || draft.replyTo) out.set(id,{at,label:text || "Draft with attachments"});
    }
    return out;
  }
  function canReopenDraft(id,at) {
    const row = closedRows.get(id);
    return !S.stopped && row?.isConnected && row.closedAt === at && readClosedDrafts()?.get(id)?.at === at;
  }
  function scheduleShelfRead(ms=0) {
    if (S.stopped) return;
    const now = Date.now(), due = Math.max(now+ms,lastRead+500);
    if (shelfTimer && shelfDue <= due) return;
    clearTimeout(shelfTimer);
    shelfDue = due;
    shelfTimer = setTimeout(() => { shelfTimer = 0; shelfPending = true; queue(); }, due-now);
  }
  const shelfChanged = event => {
    if ((event.key === draftStorageKey || event.key === null) && W.__t3ClosedDrafts?.length) scheduleShelfRead(60);
  };
  let previews = new Map();
  function drawClosedDrafts(list) {
    const hints = W.__t3ClosedDrafts;
    const signature = JSON.stringify([S.historyData?.env,hints]);
    if (signature !== shelfHints) {
      shelfHints = signature;
      shelfPending = true;
      shelfCheck = 0;
      clearTimeout(shelfTimer); shelfTimer = 0;
    }
    if (shelfPending) {
      const checked = readClosedDrafts();
      previews = checked || new Map();
      lastRead = Date.now();
      shelfPending = false;
      const waits = [500,900,1800,3300,5500,10000,10000];
      if (hints?.length && shelfCheck < waits.length) scheduleShelfRead(waits[shelfCheck++]);
      if (checked) for (const {id,at,hash} of hints || []) if (hash && lastRead-at >= 30000 && !previews.has(id))
        send({t:"forget-closed-draft",id,at});
    }
    const shown = new Set();
    let anchor = S.queuePanel;
    const typed = (hints || []).filter(h => h.text).map(({id,at,text}) => [id,{at,label:text,typed:true}]);
    for (const [id,{at,label,typed:held}] of [...previews,...typed].reverse()) {
      const native = !held && list.querySelector('[data-testid="sidebar-draft-row"][data-sidebar-row="draft:'+id+'"]');
      if (native) {
        send({t:"forget-closed-draft",id,at});
        previews.delete(id);
        continue;
      }
      shown.add(id);
      let row = closedRows.get(id);
      if (!row) {
        row = document.createElement("li");
        row.className = "t3q-saved";
        row.setAttribute("data-t3q-draft","");
        row.setAttribute("data-keybinding-capture","");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.append(document.createElement("span"));
        btn.addEventListener("click",e=>{
          e.stopPropagation();
          if (row.hasAttribute("data-typed")) { send({t:"held-text",id}); return; }
          if (!canReopenDraft(id,row.closedAt)) { scheduleShelfRead(); return; }
          send({t:"reopen-saved-draft",id,at:row.closedAt});
        });
        row.append(btn);
        if (held) { row.setAttribute("data-typed",""); btn.title = "Typed for a new chat that did not take it. Click to copy it."; }
        closedRows.set(id,row);
      }
      row.closedAt = at;
      const text = row.firstChild.firstChild;
      if (text.textContent !== label) text.textContent = label;
      if (anchor.nextElementSibling !== row) anchor.after(row);
      anchor = row;
    }
    for (const [id,row] of closedRows) if (!shown.has(id)) {
      row.remove(); closedRows.delete(id);
    }
    return shown.size > 0;
  }
  function openDrafts() {
    const split = document.documentElement.classList.contains("t3s-split");
    const main = W.__t3split?.sectionDraft;
    const drafts = split ? W.__t3SectionDrafts || [] : main?.hash === location.hash ? [main] : [];
    return [...new Map(drafts.filter(d => /^#\/draft\/[a-zA-Z0-9_-]+$/.test(d?.hash)).map(d => [d.hash, d])).values()];
  }
  function draftButton(hash) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "t3f-section-draft";
    button.dataset.draft = hash;
    button.textContent = "New chat";
    button.addEventListener("click", e => {
      e.stopPropagation();
      if (openDrafts().some(d => d.hash === hash)) send({ t: "open-beside", hash });
    });
    return button;
  }
  function renderDrafts(box, anchor, drafts, title, openKey) {
    const previous = [...box.querySelectorAll(":scope > .t3f-section-draft")];
    for (const {hash} of drafts) {
      const row = previous.find(el => el.dataset.draft === hash) || draftButton(hash);
      setAttr(row, "aria-label", `New chat in ${title}`);
      setAttr(row, "aria-current", keyOfHash(hash) === openKey ? "page" : null);
      if (!anchor) { if (row.parentElement !== box) box.append(row); }
      else if (anchor.nextElementSibling !== row) anchor.after(row);
      anchor = row;
    }
    for (const old of previous) if (!drafts.some(d => d.hash === old.dataset.draft)) old.remove();
  }
  const draftFolders = new Set();
  function renderFolderDrafts(drafts, openKey) {
    const pending = drafts.filter(d => !d.groupId && d.projectId && d.env);
    const next = new Set();
    if (pending.length) for (const b of document.querySelectorAll('button[data-sidebar-row^="folder:"]:not([data-sidebar-row$=":more"])')) {
      const li = b.closest("li");
      if (!li || isScratchKey(b.dataset.sidebarRow) || li.hasAttribute("data-t3f-hp") || S.nested.has(li) || folderBtn(li) !== b) continue;
      const matches = pending.filter(d => folderIds(b, d.env).includes(d.projectId));
      if (!matches.length) continue;
      next.add(li);
      renderDrafts(li, null, matches, b.querySelector("span.truncate")?.textContent || "project", openKey);
    }
    for (const li of draftFolders) if (!next.has(li)) renderDrafts(li, null, [], "", openKey);
    draftFolders.clear();
    for (const li of next) draftFolders.add(li);
  }
  const clearDrafts = () => { clearTimeout(shelfTimer); for (const row of closedRows.values()) row.remove(); closedRows.clear(); previews.clear(); };

  return { clearDrafts, canReopenDraft, scheduleShelfRead, shelfChanged, drawClosedDrafts, openDrafts, renderDrafts,
    renderFolderDrafts };
});
