
part("sidebar/restore", (use) => (S) => {
  const { queue, pageLog, folderBtn, folderList, pause, toast, gidOf, sidebarOwn, recordOf, acting, snoozedNow,
    archiveRead, ROW_ORDER, FOLDER_ROWS, rowOrder, folderRows, partition, rowBlocks, insertMoved, mergeOrder,
    sortedFolder, groupKeys, saveFor, archivingSettled, HOME_FOLD, homeFolded, isFolded, homeBoxes, onChevron, moved,
    spanY, sectionAt, placeIn, unanswered, sectionGroup, slideRow, dragBlocks } = S;

  const restoring = new Set();
  function settledPress(e, li) {
    return li.parentElement === folderList() && !restoring.has(li.dataset.threadItem) &&
      !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && !onChevron(e) &&
      !e.target.closest("button:not([data-sidebar-row]), textarea, input, a:not([data-sidebar-row]), [data-slot='menu-trigger'], [data-sidebar-action-for]");
  }
  function savedRecord(env, id, row) {
    let group = null;
    try { group = row.grp ? JSON.parse(row.grp) : null; } catch { return null; }
    return { environmentId:env, id, title:row.title, projectId:row.projectId, group, settledOverride:row.settledOverride,
      snoozedUntil:row.snoozedUntil, archivedAt:row.archivedAt, deletedAt:null };
  }
  function settledRecord(env, id) {
    const r = recordOf(env, id);
    if (r) return r;
    const row = S.historyData?.env === env && S.historyData.rows.find(t => t.id === id && t.section === "Settled");
    return row ? savedRecord(env, id, {...row, projectId:row.project, settledOverride:"settled", archivedAt:null}) : null;
  }
  function canRestore(r) {
    return r && r.settledOverride === "settled" && !r.archivedAt && !r.deletedAt &&
      !snoozedNow(r, Date.now()) && !archivingSettled.has(r.environmentId + ":" + r.id) && !acting.has(r.id) && !moved.has(r.id) && !unanswered.has(r.id);
  }
  function settledMotion(row, id) {
    const scroll = () => S.sidebarViewport?.scrollTop || 0;
    const startScroll = scroll(), bounds = new Map(), parts = [], touched = new Map();
    const remember = el => {
      if (el && !bounds.has(el)) bounds.set(el, spanY([el]));
      return bounds.get(el);
    };
    const part = el => { if (remember(el)) parts.push(el); };
    const list = folderList(), layout = new Map();
    for (const li of sortedFolder()) {
      layout.set(li, [li.offsetTop, li.offsetHeight, li.style.order]);
      if (!remember(li)) continue;
      remember(folderBtn(li));
      if (li.classList.contains("t3ph")) {
        for (const child of li.children) part(child);
      } else if (li.classList.contains("t3f-home")) {
        for (const child of li.children) {
          if (child.classList.contains("t3f-hrows")) for (const chat of child.children) part(chat);
          else part(child);
        }
      } else part(li);
    }
    const source = remember(row);
    function changed() {
      if (!list?.isConnected || list.children.length !== layout.size) return true;
      for (const [el, [top, height, order]] of layout) {
        if (el.parentElement !== list || el.offsetTop !== top || el.offsetHeight !== height || el.style.order !== order) return true;
      }
      return false;
    }
    const measure = els => {
      let top = Infinity, bottom = -Infinity;
      for (const el of els) {
        const r = bounds.get(el);
        if (!r || !el.isConnected) continue;
        top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom);
      }
      const dy = startScroll - scroll();
      return top < bottom ? {top:top + dy, bottom:bottom + dy} : null;
    };
    function placement(target, y) {
      let blocks;
      if (target?.kind === "home") {
        const box = homeBoxes.get(target.g);
        if (!box || isFolded(target.g)) return null;
        blocks = [...box.querySelectorAll(".t3f-hr:not([data-d])")].map(el => ({key:el.dataset.id, els:[el]}));
      } else if (target?.kind === "folder") {
        const sec = partition(sortedFolder()).secs.find(s => s.key === target.key);
        if (!sec) return null;
        blocks = rowBlocks(sec).blocks;
      } else return null;
      const keys = [];
      let gap = null, last = null, end;
      for (const block of blocks) {
        const r = measure(block.els);
        if (!r || block.key === id) continue;
        if (gap === null && y < (r.top + r.bottom) / 2) {
          gap = r.top;
          keys.push(id);
        }
        keys.push(block.key);
        last = block.els[0]; end = r.bottom;
      }
      if (!last) return null;
      if (gap === null) {
        if (target.kind === "home") {
          while (last.nextElementSibling?.matches(".t3f-hr[data-d],.t3w-list")) last = last.nextElementSibling;
        }
        gap = target.kind === "home" ? measure([last])?.bottom : end;
        if (gap == null) return null;
        keys.push(id);
      }
      target.position = keys;
      return gap + scroll() - startScroll;
    }
    let previous = null;
    function preview(target, y) {
      const gap = placement(target, y);
      if (!source || gap === previous) return;
      previous = gap;
      const height = Math.round(source.bottom - source.top);
      for (const el of parts) {
        if (el === row || !el.isConnected) continue;
        const r = bounds.get(el);
        const shift = gap === null ? 0 :
          r.top >= gap && r.bottom <= source.top ? height :
          r.top >= source.bottom && r.bottom <= gap ? -height : 0;
        if (!shift && !touched.has(el)) continue;
        if (!touched.has(el)) touched.set(el, el.style.translate);
        slideRow(el, shift);
      }
    }
    function reset() {
      for (const [el, original] of touched) {
        el.classList.remove("t3d-slide");
        el.style.translate = original;
      }
      touched.clear();
    }
    function finish(result) {
      if (!result || previous === null || !source) { reset(); return; }
      const delta = previous < source.top ? previous - source.top : previous - source.bottom;
      const pointer = row.style.pointerEvents;
      row.style.pointerEvents = "none";
      touched.set(row, row.style.translate);
      row.style.translate = `0 ${Math.round(delta)}px`;
      let timer, frame;
      const clear = () => {
        if (S.clearLanding !== clear) return;
        S.clearLanding = null;
        clearTimeout(timer);
        if (frame) cancelAnimationFrame(frame);
        row.style.pointerEvents = pointer;
        reset();
      };
      S.clearLanding = clear;
      const complete = ok => {
        if (S.clearLanding !== clear) return;
        if (ok) {
          frame = requestAnimationFrame(clear);
          timer = setTimeout(clear, 100);
        } else {
          for (const [el, original] of touched) {
            el.classList.add("t3d-slide");
            el.style.translate = original;
          }
          timer = setTimeout(clear, 160);
        }
      };
      result.then(complete, () => complete(false));
    }
    return {measure, preview, finish, changed};
  }
  function dragSettled(e, row, env, id) {
    if (!env || !id || restoring.has(env + ":" + id)) return;
    let src, y, motion;
    const start = () => {
      S.ownAt = 0;
      const r = settledRecord(env, id);
      if (!canRestore(r)) { toast("This chat is no longer available to drag. Check Settled again."); return; }
      src = { from: "settled", env, id, project: r.projectId, gid: gidOf(r) };
      motion = settledMotion(row, id);
      if (row.dataset.historyId) try { row.setPointerCapture(e.pointerId); } catch {}
    };
    const hit = ev => {
      y = ev.clientY;
      const bounds = S.sidebarViewport?.getBoundingClientRect();
      if (!src || !row.isConnected || (bounds && (y < bounds.top || y >= bounds.bottom))) return null;
      if (motion.changed()) {
        motion.finish();
        motion = settledMotion(row, id);
      }
      return sectionAt(ev, src, motion.measure);
    };
    const drop = target => {
      if (!row.isConnected || !target.el?.isConnected) return;
      if (row.dataset.historyId && (S.historyData?.env !== env ||
        !S.historyData.rows.some(r => r.id === id && r.project === src.project && r.section === "Settled"))) return;
      return restoreChat(src, target, y);
    };
    dragBlocks(e, [{ key: id, els: [row] }], 0, () => {}, true, {
      start, hit, drop, scroll:true,
      preview: target => motion?.preview(target, y),
      finish: result => motion?.finish(result)
    });
  }
  async function restoreChat(src, target, y) {
    const {env, id, project} = src, key = env + ":" + id;
    if (S.stopped || restoring.has(key)) return;
    restoring.add(key);
    let message = "The chat changed. Check Settled before trying again.";
    const fresh = () => { S.ownAt = 0; return recordOf(env, id); };
    const saved = async () => {
      const row = await archiveRead({env,id,projectId:project,state:true});
      return row && row.env === env && row.id === id ? savedRecord(env, id, row) : null;
    };
    let older = false;
    async function confirm(call, matches) {
      let failed = false;
      try { Promise.resolve(call()).catch(() => { failed = true; }); }
      catch { throw Error(message); }
      const until = Date.now() + 10000;
      for (let i = 0; i < 67 && Date.now() < until; i++) {
        await pause(i === 0 ? 16 : 150);
        if (S.stopped || failed) break;
        let seen = [fresh()];
        if (older || !seen[0]) {
          const kept = await saved();
          if (S.stopped || failed) break;
          if (!kept) continue;
          const live = fresh();
          seen = live ? [kept, live] : [kept];
        }
        if (seen.some(r => !r || r.archivedAt || r.deletedAt || r.projectId !== project || snoozedNow(r, Date.now()))) break;
        if (seen.every(matches)) return seen[0];
      }
      throw Error(message);
    }
    try {
      let r = fresh();
      older = !r;
      const kept = older ? await saved() : null;
      if (S.stopped) return;
      if (older) r = fresh() || kept;
      for (const x of older ? [r, kept] : [r]) if (!canRestore(x) || x.projectId !== project || gidOf(x) !== src.gid) throw Error(message);
      const own = sidebarOwn();
      if (!own.unsettle) throw Error("T3 could not bring this chat back. Open it and use its menu.");
      let group = null;
      if (target.kind === "home") {
        if (src.gid && r.group.name?.trim() === target.g) group = r.group;
        else {
          group = sectionGroup(env, target.g);
          if (!group || !own.all?.some(t => t.environmentId === env && gidOf(t) === group.id && !t.archivedAt && !t.deletedAt)) throw Error("Could not identify the destination group.");
        }
      } else if (target.kind === "group") {
        group = target.group;
        if (!own.all?.some(t => t.environmentId === env && gidOf(t) === group.id && !t.archivedAt && !t.deletedAt))
          throw Error("Could not identify the destination group.");
      } else if (target.kind === "keep") group = gidOf(r) ? r.group : null;
      else if (target.kind !== "folder") return;
      const position = target.kind === "folder" ? target.position : null;
      const gid = group?.id || null;
      if (gid !== src.gid) {
        if (!own.setGroup) throw Error("T3 could not move this chat. It is still settled.");
        message = "T3 did not confirm the group change. Check Settled before trying again.";
        r = await confirm(() => own.setGroup([{thread:r, group}]), t => gidOf(t) === gid);
      }
      if (S.stopped) return;
      if (r.settledOverride === "settled") {
        message = gid === src.gid ? "T3 did not confirm bringing the chat back. Check Settled." :
          "T3 confirmed the move to " + target.label + " but did not confirm restoring the chat. Check Settled in the original project.";
        if (!canRestore(r) || !sidebarOwn().unsettle) throw Error(message);
        await confirm(() => sidebarOwn().unsettle({environmentId:env, threadId:id}),
          t => t.settledOverride !== "settled" && gidOf(t) === gid);
      }
      if (S.stopped) return;
      if (position) {
        const saved = (folderRows[target.key] || []).filter(k => k !== id);
        const full = mergeOrder(saved, position.filter(k => k !== id));
        folderRows[target.key] = insertMoved(full, position, id);
        try { localStorage.setItem(FOLDER_ROWS, JSON.stringify(folderRows)); } catch {}
      }
      if (target.kind === "home") {
        const box = homeBoxes.get(target.g);
        if (target.position && box) {
          saveFor(rowOrder, target.g, insertMoved(box._tops, target.position, id));
          try { localStorage.setItem(ROW_ORDER, JSON.stringify(rowOrder)); } catch {}
        } else placeIn(target.g, id, y);
        if (isFolded(target.g)) {
          for (const k of [target.g, ...groupKeys(target.g)]) homeFolded.delete(k);
          try { localStorage.setItem(HOME_FOLD, JSON.stringify([...homeFolded])); } catch {}
        }
      }
      if (S.historyData?.env === env && S.historyData.rows.some(t => t.id === id)) {
        S.historyData = {...S.historyData, rows:S.historyData.rows.filter(t => t.id !== id)};
      }
      return true;
    } catch (err) {
      if (!S.stopped) { pageLog("Settled drag: " + err); toast(err?.message || message); }
    } finally {
      restoring.delete(key);
      if (!S.stopped) { S.ownAt = 0; S.homeSig = ""; queue(); console.debug("__t3f-refresh"); }
    }
  }

  return { restoring, settledPress, settledRecord, canRestore, dragSettled, restoreChat };
});
