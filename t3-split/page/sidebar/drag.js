
part("sidebar/drag", (use) => (S) => {
  const W = window;
  const { run, isScratchKey, threadOf, pageLog, folderList, secKey, recordOfKey, holdEscape, SEC_ORDER, ROW_ORDER,
    FOLDER_ROWS, rowOrder, folderRows, partition, rowBlocks, insertMoved, mergeOrder, groupKeys, sectionRanks,
    saveFor, homeBoxes, drawHome, onChevron, familyIn, familyInFolder, sectionAt, knownGid, moveChats } = S;

  let activeEnd = null;
  const guardClick = (ev) => { if (S.eatClicks && ev.isTrusted && ev.detail > 0) { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); } };
  function slideRow(el, shift) {
    el.classList.add("t3d-slide");
    el.style.translate = shift ? `0 ${shift}px` : "";
  }
  function dragBlocks(e, blocks, idx, done, free, cross) {
    const x0 = e.clientX, y0 = e.clientY, n = blocks.length;
    let over = null, overEl = null, scrollFrame = 0;
    const mark = (t) => {
      const el = t && t.el || null;
      if (el === overEl) return;
      if (overEl) overEl.removeAttribute("data-t3f-drop");
      overEl = el; if (el) el.setAttribute("data-t3f-drop", "");
    };
    const span = (b) => { const rs = b.els.filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect()); return rs.length ? { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)), left: rs[0].left, width: Math.max(...rs.map((r) => r.width)) } : { top: 0, bottom: 0, left: 0, width: 0 }; };
    let started = false, target = idx, mo2 = null, card = null, grabY = 0, grabX = 0, cardH = 0, rects = null, edge = Infinity, out = false;
    const all = blocks.flatMap((b) => b.els);
    activeEnd = (ok) => end(ok, true);
    const begin = () => {
      started = true; S.dragging = true;
      if (cross && cross.start) cross.start();
      rects = blocks.map(span);
      rects.forEach((r, i) => { r.room = i + 1 < n ? rects[i + 1].top - r.top : r.bottom - r.top + 8; });
      const me = rects[idx];
      card = document.createElement("div");
      card.className = "t3d-card";
      for (const el of blocks[idx].els) {
        if (!el.getClientRects().length) continue;
        const c = el.cloneNode(true);
        if (el.hasAttribute("data-thread-item")) c.classList.add("t3d-row");
        if (el.classList.contains("t3ph-item")) card.classList.add("t3ph");
        for (const m of [c, ...c.querySelectorAll("*")]) if (/^(page|true)$/.test(m.getAttribute("aria-current") || "")) m.classList.add("t3d-cur");
        for (const m of [c, ...c.querySelectorAll("*")]) for (const a of ["id", "data-sidebar-row", "data-thread-item", "data-testid", "aria-current", "data-id", "data-group", "data-history-id", "data-history-env"]) m.removeAttribute(a);
        c.style.translate = ""; c.style.order = ""; c.style.contentVisibility = "visible";
        card.appendChild(c);
      }
      card.style.left = `${me.left - 4}px`; card.style.top = `${me.top - 4}px`; card.style.width = `${me.width + 8}px`;
      document.documentElement.appendChild(card);
      cardH = card.getBoundingClientRect().height;
      grabY = y0 - me.top + 4; grabX = x0 - me.left + 4;
      const ul = folderList(); if (free && ul) edge = ul.getBoundingClientRect().right;
      blocks[idx].els.forEach((el) => el.classList.add("t3d-src"));
      document.documentElement.classList.add("t3d-dragging");
      document.documentElement.setAttribute("data-keybinding-capture", "");
      const watch = blocks[idx].els.filter((el) => el.getClientRects().length);
      mo2 = new MutationObserver(() => { if (watch.some((el) => !el.isConnected)) end(false, true); });
      for (const par of new Set(all.map((el) => el.parentElement).filter(Boolean))) mo2.observe(par, { childList: true });
    };
    const onMove = (ev) => {
      if (ev.buttons === 0 || S.stopped) { end(false); return; }
      move(ev);
      if (cross?.scroll) {
        cancelAnimationFrame(scrollFrame);
        const scroll = () => {
          if (!started || S.stopped || !S.sidebarViewport || out) return;
          const r = S.sidebarViewport.getBoundingClientRect(), x = ev.clientX, y = ev.clientY;
          if (x < r.left || x > r.right || y < r.top || y >= r.bottom) return;
          const step = Math.max(0, 32 - (r.bottom - y)) - Math.max(0, 32 - (y - r.top));
          const old = S.sidebarViewport.scrollTop;
          if (!step) return;
          S.sidebarViewport.scrollTop += Math.sign(step) * Math.ceil(Math.abs(step) / 3);
          if (old === S.sidebarViewport.scrollTop) return;
          move(ev);
          scrollFrame = requestAnimationFrame(scroll);
        };
        if (started) scrollFrame = requestAnimationFrame(scroll);
      }
    };
    const move = (ev) => {
      if (!started) {
        if (Math.abs(ev.clientY - y0) < 6 && Math.abs(ev.clientX - x0) < 6) return;
        begin();
      }
      ev.preventDefault();
      const top = ev.clientY - grabY, bottom = top + cardH;
      card.style.top = `${top}px`;
      if (free) {
        card.style.left = `${ev.clientX - grabX}px`;
        out = ev.clientX > edge + 16;
        if (out) { over = null; mark(null); cross?.preview?.(null); target = idx; blocks.forEach((b, k) => { if (k !== idx) b.els.forEach((el) => { el.style.translate = ""; }); }); return; }
      }
      if (cross) {
        over = cross.hit(ev);
        mark(over && over.kind !== "none" ? over : null);
        cross.preview?.(over);
        if (over) { target = idx; blocks.forEach((b, k) => { if (k !== idx) b.els.forEach((el) => { el.style.translate = ""; }); }); return; }
      }
      const me = rects[idx];
      let i = 0;
      rects.forEach((s, k) => {
        if (k === idx) return;
        const t = Math.min(100, (s.bottom - s.top) / 2);
        if (s.top < me.top) { if (!(top < s.bottom - t)) i++; }
        else if (bottom > s.top + t) i++;
      });
      target = i;
      const order = rects.map((r, k) => k).filter((k) => k !== idx);
      order.splice(i, 0, idx);
      let y = rects[0].top;
      for (const k of order) {
        if (k !== idx) { const shift = Math.round(y - rects[k].top); blocks[k].els.forEach(el => slideRow(el, shift)); }
        y += rects[k].room;
      }
    };
    const end = (ok, held) => {
      if (scrollFrame) cancelAnimationFrame(scrollFrame);
      W.removeEventListener("pointermove", onMove, true); W.removeEventListener("pointerup", up, true); W.removeEventListener("pointercancel", cancel, true); W.removeEventListener("keydown", key, true); W.removeEventListener("blur", cancel); W.removeEventListener("t3split-reset", cancel);
      if (activeEnd) activeEnd = null;
      if (!started) return;
      started = false;
      const dropping = ok && !out && over && over.kind !== "none";
      if (!dropping) cross?.finish?.();
      if (mo2) { mo2.disconnect(); mo2 = null; }
      if (card) { card.remove(); card = null; }
      if (!window.__t3EscHolds && !document.documentElement.classList.contains("t3s-sdrag")) document.documentElement.removeAttribute("data-keybinding-capture");
      S.eatClicks++;
      const idle = (ev) => { if (ev.buttons === 0) release(); };
      let freed = false;
      const release = () => { W.removeEventListener("pointerup", release, true); W.removeEventListener("pointerdown", release, true); W.removeEventListener("pointermove", idle, true); if (!freed) { freed = true; setTimeout(() => { S.eatClicks = Math.max(0, S.eatClicks - 1); }, 0); } };
      if (held) { W.addEventListener("pointerup", release, true); W.addEventListener("pointerdown", release, true); W.addEventListener("pointermove", idle, true); } else release();
      for (const el of all) { el.classList.remove("t3d-slide", "t3d-src"); el.style.translate = ""; }
      document.documentElement.classList.remove("t3d-dragging");
      S.dragging = null;
      mark(null);
      const landed = over; over = null;
      if (dropping) {
        try {
          const result = cross.drop(landed);
          cross.finish?.(result);
        } catch (err) { cross.finish?.(); pageLog(`drag: move failed: ${err && err.message || err}`); }
        return;
      }
      if (ok && !out && !landed && target !== idx) { const keys = blocks.map((b) => b.key); const [k] = keys.splice(idx, 1); keys.splice(target, 0, k); done(keys); }
    };
    const up = (ev) => { if (started) { move(ev); end(true); } else end(false); }, cancel = () => end(false, true);
    const key = (ev) => { if (ev.key === "Escape" && started) { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); end(false, true); W.dispatchEvent(new CustomEvent("t3split-drag-cancel")); holdEscape(); } };
    W.addEventListener("pointermove", onMove, true); W.addEventListener("pointerup", up, true); W.addEventListener("pointercancel", cancel, true); W.addEventListener("keydown", key, true); W.addEventListener("blur", cancel);
    W.addEventListener("t3split-reset", cancel);
  }
  let pressUl = null;
  const keepPressFromT3 = (e) => {
    if (e.button !== 0 || !e.target || !e.target.closest) return;
    const li = e.target.closest("li[data-thread-item]");
    if (li?.dataset.sidebarSection === "settled") {
      if (S.settledPress(e, li)) e.stopPropagation();
      return;
    }
    if (e.target.closest("button:not([data-sidebar-row]), a, input, [data-slot='menu-trigger'], [data-sidebar-action-for]")) return;
    if (e.target.closest("button[data-sidebar-row^='folder:']:not([data-sidebar-row$=':more'])")) { e.stopPropagation(); return; }
    if (li && (li.hasAttribute("data-t3q-scratch") || draggableRow(li))) e.stopPropagation();
  };
  function draggableRow(li) {
    const ul = folderList();
    if (!ul || li.parentElement !== ul || li.hasAttribute("data-t3f-d")) return null;
    const seq = [...ul.children].sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0));
    const sec = partition(seq).secs.find((x) => x.els.includes(li));
    if (!sec || !sec.key.startsWith("folder:") || isScratchKey(sec.key)) return null;
    const blocks = rowBlocks(sec).blocks.filter((b) => b.els.some((el) => el.getClientRects().length));
    const idx = blocks.findIndex((b) => b.els[0] === li);
    return idx < 0 || (blocks.length < 2 && !homeBoxes.size) ? null : { sec, blocks, idx };
  }
  function watchPressList() {
    const ul = folderList();
    if (ul === pressUl) return;
    if (pressUl) pressUl.removeEventListener("pointerdown", keepPressFromT3, true);
    pressUl = ul;
    if (ul) ul.addEventListener("pointerdown", keepPressFromT3, true);
  }
  const onDragDown = (e) => {
    S.clearLanding?.();
    if (e.button !== 0 || S.dragging || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const t = e.target;
    if (!t?.closest || t.closest("input, textarea, a:not([data-sidebar-row]), .t3f-section-draft, .t3s-disc, .t3s-inactive, .t3s-archived, .cv, .t3f-disc, .t3f-plus, .t3f-pick, .t3f-act, [data-slot='menu-trigger'], [data-sidebar-action-for]")) return;
    const historyRow = t.closest(".t3ph .t3ph-item[data-history-id]");
    if (historyRow) return S.dragSettled(e, historyRow, historyRow.dataset.historyEnv, historyRow.dataset.historyId);
    if (t.closest(".t3ph")) return;
    const settled = t.closest('li[data-thread-item][data-sidebar-section="settled"]');
    if (settled) {
      if (!S.settledPress(e, settled)) return;
      return S.dragSettled(e, settled, settled.dataset.threadItem.split(":")[0], threadOf(settled));
    }
    const sr = t.closest(".t3s-sched .t3s-rows > .t3s-sr[data-id]");
    if (sr) {
      const taskBlocks = [];
      for (const row of sr.parentElement.children) {
        if (row.classList.contains("t3w-list")) { const at = taskBlocks[taskBlocks.length - 1]; if (at?.els.includes(row.previousElementSibling)) at.els.push(row); continue; }
        if (row.dataset.bucket !== sr.dataset.bucket) continue;
        if (row.matches(".t3s-sr[data-id]")) taskBlocks.push({ key: row.getAttribute("data-id"), els: [row] });
        else if (taskBlocks.length && row.matches(".t3s-member")) taskBlocks[taskBlocks.length - 1].els.push(row);
      }
      const idx = taskBlocks.findIndex((block) => block.els[0] === sr);
      if (idx < 0 || taskBlocks.length < 2) return;
      dragBlocks(e, taskBlocks, idx, (keys) => {
        W.dispatchEvent(new CustomEvent("t3s-sched-order", { detail: keys }));
      });
      return;
    }
    const child = t.closest(".t3f-hr[data-d][data-key], .t3s-member[data-key], li[data-thread-item][data-t3f-d], li[data-thread-item][data-t3q-scratch]");
    if (child) {
      if (onChevron(e) || t.closest("button:not([data-sidebar-row]), a:not([data-sidebar-row]), textarea, .t3f-woke")) return;
      dragBlocks(e, [{ key: child.dataset.key || child.dataset.threadItem, els: [child] }], 0, () => {}, true);
      return;
    }
    const hr = t.closest(".t3f-hr");
    if (hr) {
      const list = hr.parentElement, rows = [...list.children].filter((r) => r.matches(".t3f-hr,.t3w-list")), box = hr.closest(".t3f-home"), g = box.getAttribute("data-group");
      if (hr.hasAttribute("data-d")) return;
      const blocks = [];
      for (const r of rows) { if (r.matches(".t3f-hr") && !r.hasAttribute("data-d")) blocks.push({ key: r.getAttribute("data-id"), els: [r] }); else if (blocks.length) blocks[blocks.length - 1].els.push(r); }
      const idx = blocks.findIndex((b) => b.els[0] === hr);
      if (idx < 0) return;
      const rootId = hr.getAttribute("data-id"), rootH = S.home.find((h) => h.id === rootId), rootKey = rootH && rootH.env ? `${rootH.env}:${rootId}` : null;
      let ly = 0, srcGid;
      const start = () => { S.ownAt = 0; const r = recordOfKey(rootKey); srcGid = r ? knownGid(rootId, r) : undefined; };
      dragBlocks(e, blocks, idx, (keys) => { const skip = box._openBeyond && box._openBeyond !== rootId ? box._openBeyond : null; saveFor(rowOrder, g, insertMoved(box._tops, skip ? keys.filter((k) => k !== skip) : keys, rootId, box._cut && rootId !== box._openBeyond ? S.MORE_LIMIT - 1 : Infinity)); try { localStorage.setItem(ROW_ORDER, JSON.stringify(rowOrder)); } catch {} S.homeSig = ""; drawHome(); }, true,
        { start, hit: (ev) => { ly = ev.clientY; return sectionAt(ev, { key: "home:" + g, from: "home" }); }, drop: (t) => moveChats(familyIn(g, rootId), t, ly, false, srcGid) });
      return;
    }
    const rowLi = t.closest("li[data-thread-item]");
    if (rowLi && !onChevron(e)) {
      const d = draggableRow(rowLi);
      if (!d) return;
      const { sec, blocks, idx } = d;
      const rootKey = rowLi.getAttribute("data-thread-item") || "";
      let ly = 0, srcGid;
      const start = () => { S.ownAt = 0; const r = recordOfKey(rootKey); srcGid = r ? knownGid(r.id, r) : undefined; };
      dragBlocks(e, blocks, idx, (keys) => {
        folderRows[sec.key] = mergeOrder(folderRows[sec.key], keys); try { localStorage.setItem(FOLDER_ROWS, JSON.stringify(folderRows)); } catch {}
        run();
      }, true, { start, hit: (ev) => { ly = ev.clientY; return sectionAt(ev, { key: sec.key, from: "folder" }); }, drop: (t) => moveChats(familyInFolder(sec.key, rootKey), t, ly, false, srcGid) });
      return;
    }
    const head = t.closest(".t3f-hh, button[data-sidebar-row^='folder:']:not([data-sidebar-row$=':more'])");
    const li = head && head.closest("li");
    const ul = folderList();
    if (!li || !ul || li.parentElement !== ul || !secKey(li)) return;
    const seq = [...ul.children].sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0));
    const all = partition(seq).secs;
    const secs = all.filter((s) => s.els.some((el) => el.getClientRects().length));
    const idx = secs.findIndex((s) => s.els[0] === li);
    if (idx < 0 || secs.length < 2) return;
    dragBlocks(e, secs.map((s) => ({ key: s.key, els: s.els, card: s.els[0] })), idx, (keys) => {
      S.secOrder = mergeOrder(all.map((s) => s.key), keys);
      S.secOrder.forEach((name, position) => {
        if (name.startsWith("home:")) for (const key of groupKeys(name.slice(5))) sectionRanks[key] = position;
      });
      try {
        localStorage.setItem(SEC_ORDER, JSON.stringify(S.secOrder));
        localStorage.setItem("t3f-section-ranks", JSON.stringify(sectionRanks));
      } catch {}
      run();
    });
  };
  const endDrag = () => { if (activeEnd) activeEnd(false); };
  const leavePressList = () => { if (pressUl) pressUl.removeEventListener("pointerdown", keepPressFromT3, true); pressUl = null; };

  return { endDrag, leavePressList, guardClick, slideRow, dragBlocks, draggableRow, watchPressList, onDragDown };
});
