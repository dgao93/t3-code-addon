
part("sidebar/archive", (use) => (S) => {
  const { token, pause, sidebarOwn } = S;

  let archiveView = null, archiveVisit = 0, archiveSerial = 0, archiveQuery = "", archiveLimit = 40;
  const archiveRequests = new Map(), restoringArchive = new Set();
  const archiveClient = Math.random().toString(36).slice(2);
  function archiveReply(key,data) {
    const request = archiveRequests.get(key);
    if (request) request.finish(data);
  }
  function archiveRead(check, tab = false) {
    return new Promise(resolve=>{
      const key = archiveClient+"-"+(++archiveSerial);
      const timeout = setTimeout(()=>archiveReply(key,null),3500);
      archiveRequests.set(key,{tab, finish:data=>{
        clearTimeout(timeout); archiveRequests.delete(key); resolve(data);
      }});
      console.debug("__t3f-archive "+JSON.stringify({token,key,check}));
    });
  }
  function leaveArchive(all = false) {
    archiveVisit++;
    if (archiveView) clearTimeout(archiveView.timer);
    archiveView = null;
    for (const request of [...archiveRequests.values()]) if (all || request.tab) request.finish(null);
  }
  const archiveActive = view => !S.stopped && view === archiveView && S.queueMode === "archive" &&
    view.visit === archiveVisit && view.input.isConnected;
  const archiveWords = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const archiveIdentity = row => JSON.stringify([row.env,row.id,row.stamp]);
  function archiveStatus(view,text) {
    if (view.status.textContent !== text) view.status.textContent = text;
  }
  function renderArchive(view) {
    if (!archiveActive(view)) return;
    const terms = archiveWords(archiveQuery).trim().split(/\s+/).filter(Boolean);
    const rows = view.rows.filter(row=>terms.every(word=>row.match.includes(word)));
    const focused = view.list.contains(document.activeElement) ? document.activeElement.dataset.archiveKey : null;
    const items = document.createDocumentFragment();
    const count = rows.length;
    view.count.textContent = view.error ? "Archive unavailable" : !view.loaded ? "Loading archive…" :
      !count ? (terms.length ? "No matching chats" : "No archived chats") :
      (terms.length ? count+" of "+view.rows.length : count) + (view.rows.length===1 ? " chat" : " chats") + " · This computer";
    for (const row of rows.slice(0,archiveLimit)) {
      const item = document.createElement("div");
      item.className="t3a-row";
      const info = document.createElement("div"), name=document.createElement("div"), meta=document.createElement("div");
      name.className="t3a-name"; name.textContent=row.title; name.dir="auto";
      meta.className="t3a-meta"; meta.textContent=row.project+" · "+S.historyDate(row.stamp);
      info.append(name,meta);
      const button=document.createElement("button");
      button.type="button"; button.className="t3a-restore";
      button.dataset.archiveKey=archiveIdentity(row);
      button.setAttribute("aria-label","Restore "+row.title+" in "+row.project);
      button.disabled=restoringArchive.has(button.dataset.archiveKey);
      button.textContent=button.disabled ? "Restoring…" : "Restore";
      button.addEventListener("click",()=>restoreArchived(view,row,button));
      item.append(info,button); items.append(item);
    }
    if (count>archiveLimit) {
      const more=document.createElement("button");
      more.type="button"; more.className="t3a-more";
      more.textContent="Show "+Math.min(40,count-archiveLimit)+" more";
      more.dataset.archiveKey="more";
      more.addEventListener("click",()=>{archiveLimit+=40;renderArchive(view)});
      items.append(more);
    }
    view.list.replaceChildren(items);
    if (view.loaded && !view.error && view.scroll) {
      if (S.sidebarViewport) S.sidebarViewport.scrollTop=view.scroll;
      view.scroll=0;
    }
    if (focused) {
      const buttons=[...view.list.querySelectorAll("button")];
      const match=buttons.find(b=>b.dataset.archiveKey===focused && focused!=="more");
      (match || view.input).focus({preventScroll:true});
    }
  }
  async function refreshArchive(view,force=false) {
    if (!archiveActive(view)) return;
    clearTimeout(view.timer);
    if (!force && view.loaded && (view.hover || view.list.contains(document.activeElement))) {
      view.timer=setTimeout(()=>refreshArchive(view),1500);
      return;
    }
    const seq=++view.request;
    const data=await archiveRead(undefined,true);
    if (!archiveActive(view) || view.request!==seq) return;
    if (!force && view.loaded && (view.hover || view.list.contains(document.activeElement))) {
      view.timer=setTimeout(()=>refreshArchive(view),1500);
      return;
    }
    const invalid=!data?.env || !Array.isArray(data.rows) ||
      (S.historyData?.env && data.env!==S.historyData.env);
    const sig=invalid ? "error" : JSON.stringify(data);
    if (force || view.sig!==sig) {
      view.sig=sig; view.loaded=true; view.error=invalid;
      view.rows=invalid ? [] : data.rows.filter(r=>typeof r.id==="string" && r.id && r.stamp).map(r=>{
        const title=r.title?.trim() || "Untitled chat", project=r.project?.trim() || "No Project";
        return {env:data.env,id:r.id,stamp:r.stamp,projectId:r.projectId,title,project,match:archiveWords(title+" "+project)};
      });
      renderArchive(view);
    }
    view.timer=setTimeout(()=>refreshArchive(view),5000);
  }
  async function restoreArchived(view,row,button) {
    if (!archiveActive(view) || !button.isConnected || button.disabled) return;
    const key=archiveIdentity(row);
    if (restoringArchive.has(key)) return;
    restoringArchive.add(key);
    if (document.activeElement===button) view.input.focus({preventScroll:true});
    button.disabled=true; button.textContent="Restoring…";
    let notice="", submitted=false;
    try {
      const check={env:row.env,id:row.id,projectId:row.projectId};
      const before=await archiveRead(check,true);
      if (!archiveActive(view)) return;
      if (!button.isConnected || !view.rows.includes(row)) {
        notice="Archive changed. Check the list.";return;
      }
      if (!before || before.env!==row.env || before.id!==row.id || before.stamp!==row.stamp) {
        notice="Archive changed or unavailable. Refreshing…"; return;
      }
      S.ownAt=0;
      const actions=sidebarOwn(true).archiveActions;
      if (!actions) { notice="Restore unavailable here. Use Settings > Archive."; return; }
      const ref={environmentId:row.env,threadId:row.id};
      submitted=true;
      const result=await actions.unarchiveThread(ref,{navigate:false});
      if (!archiveActive(view)) return;
      if (result?._tag==="Failure") { notice="T3 could not restore this chat.";return; }
      let after=await archiveRead(check,true);
      if (result?._tag==="Success" && after?.stamp===row.stamp) {
        await pause(500);
        if (!archiveActive(view)) return;
        after=await archiveRead(check,true);
      }
      notice=after && after.env===row.env && after.id===row.id && after.stamp===null ?
        "Restored "+row.title : "Restore not yet confirmed. Check the refreshed list.";
    } catch { notice=submitted ? "Restore not confirmed. Check the list." : "Restore unavailable."; }
    finally {
      restoringArchive.delete(key);
      if (archiveActive(view)) archiveStatus(view,notice);
      if (archiveView && archiveActive(archiveView)) refreshArchive(archiveView,true);
    }
  }
  function showArchive(panel) {
    if (archiveView && archiveActive(archiveView)) return;
    leaveArchive();
    const input=document.createElement("input"),count=document.createElement("div"),
      status=document.createElement("div"),list=document.createElement("div"),top=document.createElement("div");
    input.type="search";input.autocomplete="off";input.spellcheck=false;
    input.placeholder="Search archived chats";input.setAttribute("aria-label","Search archived chats by title or project");
    input.value=archiveQuery;
    count.className="t3a-count";status.className="t3a-notice";status.setAttribute("role","status");
    list.className="t3a-list";top.className="t3a-top";
    const view=archiveView={visit:archiveVisit,input,count,status,list,request:0,rows:[],scroll:S.tabScroll.get("archive")||0};
    list.addEventListener("pointerenter",()=>{view.hover=true});
    list.addEventListener("pointerleave",()=>{view.hover=false});
    input.addEventListener("input",()=>{
      archiveQuery=input.value; archiveLimit=40; view.scroll=0; archiveStatus(view,"");
      if (S.sidebarViewport) S.sidebarViewport.scrollTop=0;
      renderArchive(view);
    });
    input.addEventListener("keydown",e=>{
      if (e.key==="Escape" && input.value && !e.isComposing) {
        e.preventDefault();e.stopPropagation();S.holdEscape();input.value="";input.dispatchEvent(new Event("input"));
      }
    });
    top.append(input,count,status);panel.replaceChildren(top,list);
    renderArchive(view);refreshArchive(view);
  }

  return { archiveReply, archiveRead, leaveArchive, showArchive };
});
