
part("sidebar/settled", (use) => (S) => {
  const { send } = use("kernel");
  const { queue, shelved, setAttr, folderBtn, folderList, secKey, isTail, pause, openNow, toast, inSidebar, gidOf,
    rowFns, sidebarOwn, recordOf, archiveRead, closePick, openPick, folderIds } = S;

  const historyBoxes = new Map();
  function clearProjectHistory() {
    for (const box of historyBoxes.values()) {
      if (box.li.contains(document.activeElement) && box.button.isConnected) box.button.focus({preventScroll:true});
      box.li.remove();
    }
    historyBoxes.clear();
  }
  function historyDate(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return "";
    return ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()] + " " +
      (d.getMonth()+1) + "/" + d.getDate() + (d.getFullYear() === new Date().getFullYear() ? "" : "/" + d.getFullYear());
  }
  const archivingSettled = new Set();
  async function archiveSettled(env, entry) {
    const {id,project:projectId,title,stamp} = entry, key = env + ":" + id;
    const current = () => {
      S.ownAt = 0;
      const r = recordOf(env,id);
      return r ? r.settledOverride === "settled" && !r.archivedAt && !r.deletedAt :
        S.historyData?.env === env && S.historyData.rows.some(t => t.id === id && t.section === "Settled");
    };
    const unsure = "Not archived. This chat, or a side chat of it, is busy or has changed.";
    if (S.restoring.has(key)) { toast("This chat is being brought back. Try again in a moment."); return; }
    if (archivingSettled.has(key) || !current()) return;
    archivingSettled.add(key);
    const check = {env,id,projectId};
    let submitted = false;
    try {
      const before = await archiveRead({...check,settled:true});
      if (S.stopped) return;
      if (!before || before.env !== env || before.id !== id || before.stamp !== stamp ||
          before.title !== title || !current()) {
        toast(unsure);
        return;
      }
      const {archiveActions:actions, archiveCommand} = sidebarOwn(true);
      if (!actions) { toast("Archive unavailable. Open the chat and use its menu."); return; }
      submitted = true;
      let archived = false, direct = false;
      let result = await actions.archiveThread({environmentId:env,threadId:id},{onArchived:()=>{ archived = true; }});
      if (S.stopped) return;
      if (!archived && result?._tag === "Success" && archiveCommand) {
        submitted = false;
        const again = await archiveRead({...check,settled:true});
        if (S.stopped) return;
        if (!again || again.env !== env || again.id !== id || again.stamp !== stamp ||
            again.title !== title || !current()) {
          toast(unsure);
          return;
        }
        submitted = direct = true;
        result = await archiveCommand({environmentId:env,input:{threadId:id}});
        if (S.stopped) return;
        archived = result?._tag === "Success";
      }
      let after = await archiveRead(check);
      if (archived && after?.stamp === null) {
        await pause(500);
        if (S.stopped) return;
        after = await archiveRead(check);
      }
      if (S.stopped) return;
      if (after?.env === env && after.id === id && after.stamp) {
        if (direct) {
          if (S.historyData?.env === env) S.historyData = {...S.historyData, rows:S.historyData.rows.filter(r => r.id !== id)};
          queue(); console.debug("__t3f-refresh-history");
          toast("Archived " + (title || "Untitled chat") + ". Restore it from the Archive tab.");
        }
        return;
      } else if (!archived && result?._tag === "Success" && after?.stamp === null) {
        toast("T3 hasn't loaded this chat. Open it first, then use its Archive menu.");
      } else toast("Archive not confirmed. Check the Archive tab.");
    } catch { if (!S.stopped) toast(submitted ? "Archive not confirmed. Check the Archive tab." : "Archive unavailable."); }
    finally { archivingSettled.delete(key); }
  }
  function settledMenu(row, env, entry, event) {
    event.preventDefault();
    event.stopPropagation();
    const id = entry.id, key = env + ":" + id;
    const current = () => {
      if (S.stopped || !env || !id) return false;
      if (row.dataset.threadItem && (!row.isConnected || row.dataset.threadItem !== key || !shelved(row))) return false;
      S.ownAt = 0;
      const record = recordOf(env,id);
      if (record) return record.settledOverride === "settled" && !record.archivedAt && !record.deletedAt;
      return row.dataset.threadItem === key && shelved(row) ||
        S.historyData?.env === env && S.historyData.rows.some(r => r.id === id && r.section === "Settled");
    };
    if (!current()) { queue(); return; }
    closePick();
    S.menuKeys = [key]; S.menuAt = Date.now();
    const native = rowFns(), hasNative = typeof native?.onContextMenu === "function";
    const r = row.getBoundingClientRect();
    const pos = event.type === "keydown" ? {x:r.left+12,y:r.bottom} : {x:event.clientX,y:event.clientY};
    const showNative = () => native.onContextMenu({environmentId:env,threadId:id},pos,false,!!entry.project);
    const local = entry.project && S.historyData?.env === env && S.historyData.rows.some(t =>
      t.id === id && t.project === entry.project && t.section === "Settled" && t.stamp === entry.stamp);
    const direct = local && sidebarOwn(true).archiveActions;
    if (hasNative && (!local || (!direct && recordOf(env,id)))) {
      showNative();
      return;
    }
    const items = [{title:"Open thread", run:() => {
      const hash = "#/" + encodeURIComponent(env) + "/" + encodeURIComponent(id);
      send({t:"open-beside",hash});
    }}];
    if (typeof sidebarOwn().unsettle === "function" && !S.restoring.has(key) && S.canRestore(S.settledRecord(env,id))) {
      items.push({title:"Un-settle thread", run:() => {
        const r = S.settledRecord(env,id);
        if (S.canRestore(r)) S.restoreChat({env,id,project:r.projectId,gid:gidOf(r)},{kind:"keep"});
        else toast("This chat changed. Check the list.");
      }});
    }
    const select = item => { if (current()) item.run(); else toast("This chat changed. Check the list."); };
    if (direct) items.push({title:"Archive thread", run:() => archiveSettled(env,entry)});
    if (hasNative && recordOf(env,id)) items.push({title:"More actions…",run:showNative});
    openPick(null,row,items,select);
  }
  function fillHistory(box, rows, env, folder) {
    const li = box.li, focused = li.contains(document.activeElement) ? document.activeElement : null;
    const next = [];
    const label = "Settled", entries = rows;
    const heading = document.createElement("button");
    heading.type = "button";
    heading.className = "t3ph-toggle";
    heading.dataset.section = label;
    const total = document.createElement("span");
    total.className = "t3f-total";
    total.textContent = " (" + entries.length + ")";
    heading.append(label, total);
    const expanded = box.open;
    heading.setAttribute("aria-expanded",String(expanded));
    const toggle = () => {
      if (expanded) { box.open = false; box.more = false; }
      else box.open = true;
      fillHistory(box, rows, env, folder);
    };
    heading.addEventListener("click",toggle);
    heading.addEventListener("keydown", event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault(); event.stopPropagation();
        if ((event.key === "ArrowRight") !== expanded) toggle();
      }
    });
    next.push(heading);
    if (expanded) {
      const limit = 20;
      if (entries.length <= limit) box.more = false;
      const all = box.more;
      const foldLeft = event => {
        if (event.key !== "ArrowLeft" || event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
        event.preventDefault(); event.stopPropagation();
        heading.focus({preventScroll:true}); toggle();
      };
      for (const entry of (all ? entries : entries.slice(0,limit))) {
        const row = document.createElement("button");
        row.className = "t3ph-item";
        row.dataset.section = label;
        row.dataset.historyId = entry.id;
        row.dataset.historyEnv = env;
        const title = document.createElement("span"), date = document.createElement("span");
        title.textContent = entry.title || "Untitled chat";
        date.textContent = historyDate(entry.stamp);
        row.append(title, date);
        row.type = "button";
        setAttr(row,"aria-current",openNow() === env + ":" + entry.id ? "page" : null);
        row.addEventListener("keydown",foldLeft);
        let keyboardMenuAt = 0;
        row.addEventListener("contextmenu",event => {
          if (event.button !== 2 && Date.now() - keyboardMenuAt < 350) {
            event.preventDefault(); event.stopPropagation(); return;
          }
          settledMenu(row,env,entry,event);
        });
        row.addEventListener("keydown",event => {
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            keyboardMenuAt = Date.now();
            settledMenu(row,env,entry,event);
          }
        });
        row.addEventListener("click", () => {
          if (!row.isConnected || !S.historyData?.rows.some(r => r.id === entry.id && r.section === "Settled")) return;
          S.ownAt = 0;
          const current = recordOf(env, entry.id);
          if (current && (current.archivedAt || current.deletedAt || current.settledOverride !== "settled")) return;
          const hash = "#/" + encodeURIComponent(env) + "/" + encodeURIComponent(entry.id);
          send({ t:"open-beside", hash });
        });
        next.push(row);
      }
      if (entries.length > limit) {
        const more = document.createElement("button");
        more.className = "t3ph-more"; more.type = "button"; more.dataset.section = label;
        more.textContent = all ? "Show less" : "Show " + (entries.length - limit) + " more";
        more.setAttribute("aria-expanded",String(all));
        more.addEventListener("keydown",foldLeft);
        more.addEventListener("click", () => {
          if (all) box.more = false; else box.more = true;
          fillHistory(box,rows,env,folder);
          if (all) li.querySelector(".t3ph-more[data-section=" + label + "]")?.scrollIntoView?.({block:"nearest"});
        });
        next.push(more);
      }
    }
    li.replaceChildren(...next);
    if (focused) {
      const same = next.find(item => item.tagName === "BUTTON" && item.className === focused.className && item.dataset.section === focused.dataset.section &&
        item.dataset.historyId === focused.dataset.historyId);
      (same || next.find(item => item.classList.contains("t3ph-toggle") && item.dataset.section === focused.dataset.section) ||
        next[0] || folder).focus({preventScroll:true});
    }
  }
  function drawProjectHistory() {
    if (S.dragging || S.renaming || S.stopped) return;
    const list = folderList();
    if (!list || !S.historyData?.rows?.length) { clearProjectHistory(); return; }
    if (list.querySelector(":scope > .z-20")) return;
    const used = new Set(), active = openNow();
    const live = new Set();
    for (const li of list.querySelectorAll("li[data-thread-item]")) {
      if (!shelved(li)) live.add(li.dataset.threadItem);
    }
    const own = sidebarOwn();
    const visible = S.historyData.rows.filter(r => {
      const key = S.historyData.env + ":" + r.id;
      if (r.section !== "Settled" || live.has(key)) return false;
      const record = own.byKey?.get(key) || own.map?.get(key);
      return !record || record.settledOverride === "settled";
    });
    const children = [...list.children].filter(li => !li.classList.contains("t3ph"));
    for (let i = 0; i < children.length; i++) {
      const first = children[i], button = folderBtn(first);
      if (!button || button.getAttribute("aria-expanded") !== "true" || first.hasAttribute("data-t3f-hp") || S.nested.has(first)) continue;
      const ids = folderIds(button,S.historyData.env);
      if (!ids.length) continue;
      const key = JSON.stringify([button.dataset.sidebarRow,S.historyData.env,ids]);
      let box = historyBoxes.get(key);
      const rows = visible.filter(row => ids.includes(row.project));
      if (!rows.length) continue;
      const rowIds = JSON.stringify(rows.map(r => r.id));
      if (!box || box.data !== S.historyData || box.button !== button || box.rowIds !== rowIds) {
        if (!box) {
          const li = document.createElement("li");
          li.className = "t3ph";
          li.setAttribute("data-keybinding-capture","");
          for (const type of ["pointerdown","mousedown","click","dblclick","contextmenu"]) li.addEventListener(type,e=>e.stopPropagation());
          box = {li,open:false,more:false};
          historyBoxes.set(key,box);
        }
        box.data = S.historyData; box.button = button; box.rowIds = rowIds;
        fillHistory(box,rows,S.historyData.env,button);
      }
      used.add(key);
      let last = first;
      while (i + 1 < children.length) {
        const item = children[i+1];
        if (secKey(item) || isTail(item) || item.classList.contains("t3q")) break;
        last = item; i++;
      }
      if (last.nextElementSibling !== box.li) last.after(box.li);
      for (const row of box.li.querySelectorAll("button[data-history-id]")) {
        setAttr(row,"aria-current",row.dataset.historyEnv + ":" + row.dataset.historyId === active ? "page" : null);
      }
    }
    for (const [key,box] of historyBoxes) if (!used.has(key)) {
      if (box.li.contains(document.activeElement) && box.button.isConnected) box.button.focus({preventScroll:true});
      box.li.remove(); historyBoxes.delete(key);
    }
  }
  function listSettled(t) {
    if (S.historyData && S.historyData.env !== t.environmentId) return false;
    if (S.historyData?.env === t.environmentId && t.projectId && t.lineage?.relationshipToParent !== "subagent" && !S.runs.has(t.id)) {
      const listed = S.historyData.rows.find((r) => r.id === t.id);
      if (listed && (!t.settledAt || t.settledAt === listed.stamp)) { queue(); return false; }
      S.historyData = { ...S.historyData, rows: [{ project: t.projectId, id: t.id, title: t.title, section: "Settled", stamp: t.settledAt || new Date().toISOString(),
        snoozedUntil: t.snoozedUntil ?? null, grp: t.group ? JSON.stringify(t.group) : null }, ...S.historyData.rows.filter((r) => r !== listed)] };
      queue();
    }
    return true;
  }
  const onShelfMenu = event => {
    if (event.defaultPrevented || event.target?.closest?.('input, textarea, [contenteditable="true"], [data-sidebar-action-for]')) return;
    const row = event.target?.closest?.('li[data-sidebar-section="settled"][data-thread-item]');
    if (!row || !inSidebar(row)) return;
    const key = row.dataset.threadItem, i = key.indexOf(":");
    if (i > 0) settledMenu(row,key.slice(0,i),{id:key.slice(i+1)},event);
  };

  return { clearProjectHistory, historyDate, archivingSettled, drawProjectHistory, listSettled, onShelfMenu };
});
