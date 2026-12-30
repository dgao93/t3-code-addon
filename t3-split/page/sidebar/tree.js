
part("sidebar/tree", (use) => (S) => {
  const rules = use("rules");
  const { shut, INDENT, MAX, COLOR, queue, localId, rowOf, isHome, isRun, isAway, projIds, hiddenFolder, pageLog, px,
    setStyle, setAttr, norm, folderBtn, folderList, secKey, isTail, openNow, sidebarOwn, updateSidebarEdges,
    nativeKind, folderProgress, familyMark, collectQueue, sortScratch, drawQueue, refreshIdleForks, idleRow,
    clearWorkers, drawWorkers, nestKeys, readNested, foldNested, orderSections, clearProjectHistory,
    drawProjectHistory, drawHome, watchPressList } = S;

  const ordered = new Set();
  const decorated = new Set();
  const hpMarked = new Set(), strays = new Map(), strayLogged = new Set();
  const runKey = (li) => {
    if (!li.hasAttribute("data-thread-item") || isAway(li)) return null;
    const r = rowOf(li);
    const par = (r && r.getAttribute("data-sidebar-parent")) || "";
    return (li.getAttribute("data-sidebar-section") || "") + "|" + (nestKeys.get(par) || par);
  };
  const MARKS = ["data-t3f", "data-t3f-d", "data-t3f-glast", "data-t3f-kids", "data-t3f-shut", "data-t3f-hide", "data-t3f-merged", "data-t3f-att", "data-t3f-in", "inert"];
  const described = new Set(), curMarked = new Set();
  const savedCurrent = new Map();
  function restoreCurrent(row, saved) {
    if (row.getAttribute("aria-current") === saved.applied) setAttr(row, "aria-current", saved.original);
    savedCurrent.delete(row);
  }
  const titleOf = (li) => { const r = rowOf(li), s = r && r.querySelector("span[dir]"); return norm(s ? s.textContent : ((r && r.getAttribute("aria-label")) || "").split(", ")[0]); };
  const groupName = (key) => {
    if (!key || !key.startsWith("group:")) return null;
    const b = document.querySelector(`button[data-sidebar-row="${CSS.escape(key)}"]`), s = b && b.querySelector("span.truncate");
    return s ? norm(s.textContent) : null;
  };
  const heads = new Set();
  const isSection = (key) => {
    if (!key || !/^group:(pinned|active):/.test(key)) return false;
    const b = document.querySelector(`button[data-sidebar-row="${CSS.escape(key)}"]`), sp = b && b.querySelector("span.truncate");
    return !!sp && rules.isSection(sp.textContent);
  };
  let secs = new Set();
  const SEC_PROPS = ["--t3f-sfs", "--t3f-sfw", "--t3f-sfc"];
  const PROPS = ["padding-inline-start", "--t3f-w", "--t3f-bg", "--t3f-bp", "--t3f-ex", "--t3f-c", "--t3f-cx", "--t3f-nx", "--t3f-n"];
  function clear(li) {
    for (const a of MARKS) li.removeAttribute(a);
    for (const p of PROPS) li.style.removeProperty(p);
    const row = rowOf(li);
    if (row && described.has(row)) { row.removeAttribute("aria-description"); described.delete(row); }
  }
  function nestRun(run, info, merges) {
    const byTid = new Map();
    for (const li of run) byTid.set(localId(li), li);
    const kids = new Map(), top = [];
    for (const li of run) {
      const tid = localId(li), p = S.forks[tid];
      let ok = !!p && p !== tid && byTid.has(p);
      for (let a = p, n = 0; ok && a && byTid.has(a); a = S.forks[a], n++) if (a === tid || n > 50) ok = false;
      if (ok) { const pl = byTid.get(p); if (!kids.has(pl)) kids.set(pl, []); kids.get(pl).push(li); } else top.push(li);
    }
    const gkey = run[0] && rowOf(run[0]) && rowOf(run[0]).getAttribute("data-sidebar-parent");
    const gname = groupName(gkey);
    const merged = gname && top.length === 1 && titleOf(top[0]) === gname ? top[0] : null;
    if (merged) merges.set(gkey, merged);
    if (!kids.size && !merged) return null;
    const out = [];
    const count = (li) => (kids.get(li) || []).reduce((n, k) => n + 1 + count(k), 0);
    const forksUnder = (li) => (kids.get(li) || []).flatMap((k) => [k, ...forksUnder(k)]);
    const put = (li, d, chain, root, last, hidden) => {
      out.push(li);
      const ks = kids.get(li) || [];
      const f = { d: Math.min(d, MAX), chain, root: d ? root : li, last, hidden };
      if (ks.length) { f.kids = count(li); f.shut = shut.has(localId(li)); if (f.shut) f.below = forksUnder(li); }
      if (d || ks.length) info.set(li, f);
      ks.forEach((k, i) => put(k, d + 1, d ? chain.concat(!last) : [], d ? root : li, i === ks.length - 1, hidden || f.shut));
    };
    if (merged) {
      out.push(merged);
      info.set(merged, { d: 0, chain: [], merged: true });
      for (const k of kids.get(merged) || []) put(k, 0, [], null, false, false);
    } else for (const li of top) put(li, 0, [], null, false, false);
    return out;
  }
  function markCurrent(openKey, splitNow) {
    for (const [row, saved] of savedCurrent) {
      if (!splitNow || !row.isConnected) restoreCurrent(row, saved);
    }
    for (const li of document.querySelectorAll("li[data-thread-item]")) {
      const current = splitNow && !!openKey && li.getAttribute("data-thread-item") === openKey;
      setAttr(li, "data-t3f-cur", current ? "" : null);
      if (current) curMarked.add(li);
      if (!splitNow) continue;
      const row = rowOf(li);
      if (!row) continue;
      const actual = row.getAttribute("aria-current");
      const applied = current ? "page" : null;
      const prior = savedCurrent.get(row);
      if (prior && actual !== prior.applied) savedCurrent.delete(row);
      if (actual === applied) continue;
      const saved = savedCurrent.get(row) || { original: actual };
      saved.applied = applied;
      savedCurrent.set(row, saved);
      setAttr(row, "aria-current", applied);
    }
    for (const li of curMarked) if (!li.isConnected || !li.hasAttribute("data-t3f-cur")) { li.removeAttribute("data-t3f-cur"); curMarked.delete(li); }
  }
  function orderLists(lists, nestChanged, info, merges, glast, used, groupEnds) {
    for (const ul of lists) {
      let lis = [...ul.children].filter(child => !child.classList.contains("t3w-list"));
      if (lis.some((li) => li.classList.contains("z-20"))) { for (const li of lis) if (decorated.has(li)) used.add(li); continue; }
      const seq = [];
      let any = false;
      if (ul === folderList() && nestChanged) { lis = foldNested(lis); any = true; }
      for (let i = 0; i < lis.length;) {
        const key = runKey(lis[i]);
        if (key == null) { seq.push(lis[i]); i++; continue; }
        let j = i;
        while (j < lis.length && (runKey(lis[j]) === key || isAway(lis[j]))) j++;
        const span = lis.slice(i, j), run = span.filter((li) => !isAway(li)), homes = span.filter(isAway);
        const out = nestRun(run, info, merges);
        if (S.workerRows.length) groupEnds.add((out || run).findLast(li => {
          const f = info.get(li);
          return !f?.hidden && !f?.merged;
        }));
        if (out) {
          any = true;
          seq.push(...out);
          if (lis[i].querySelector(":scope > span[aria-hidden]") && !isSection(rowOf(lis[i]) && rowOf(lis[i]).getAttribute("data-sidebar-parent"))) {
            const shown = out.filter((li) => { const f = info.get(li) || {}; return !f.hidden && !f.merged; });
            const domLast = run[run.length - 1], seenLast = shown[shown.length - 1] || out[out.length - 1];
            if (domLast !== seenLast) { glast.add(seenLast); info.set(domLast, Object.assign(info.get(domLast) || {}, { gmid: true })); }
          }
        } else seq.push(...run);
        seq.push(...homes);
        i = j;
      }
      const sorted = ul === folderList() ? orderSections(seq) : null;
      if (S.queueMode === "scratch" && ul === folderList()) {
        sortScratch(sorted || seq, info);
        any = true;
      }
      watchPressList();
      if (sorted) { seq.length = 0; seq.push(...sorted); }
      if (any || sorted) {
        ordered.add(ul);
        seq.forEach((li, n) => setStyle(li, "order", String(n)));
      } else if (ordered.has(ul)) {
        ordered.delete(ul);
        for (const li of lis) li.style.removeProperty("order");
      }
    }
  }
  function drawLines(info, glast, used, openKey) {
    const meas = new Map();
    for (const [li, f] of info) {
      const m = {};
      if (f.d) { const rrow = rowOf(f.root); m.pad0 = px(getComputedStyle(f.root).paddingInlineStart); m.base = rrow ? px(getComputedStyle(rrow).paddingInlineStart) : 0; m.lx = li.getBoundingClientRect().left; }
      if (f.gmid) { const sp = li.querySelector(":scope > span[aria-hidden]"), cs = sp && getComputedStyle(sp); if (cs) m.g = { color: cs.color, op: px(cs.opacity), left: px(cs.left) }; }
      meas.set(li, m);
    }
    for (const [li, f] of info) {
      const m = meas.get(li);
      used.add(li);
      decorated.add(li);
      setAttr(li, "data-t3f", "");
      const bg = [], bp = [];
      if (f.d) {
        const pad0 = m.pad0, base = m.base;
        const root = info.get(f.root);
        if (root) root.branchStart = pad0 + base + 4;
        const dpr = window.devicePixelRatio || 1;
        const lx = m.lx;
        const x = (step) => Math.round((lx + pad0 + base + 4 + (step - 1) * INDENT) * dpr) / dpr - lx;
        setStyle(li, "--t3f-w", `${1 / dpr}px`);
        setAttr(li, "data-t3f-d", String(f.d));
        setStyle(li, "padding-inline-start", `${pad0 + f.d * INDENT}px`);
        setStyle(li, "--t3f-ex", `${x(f.d)}px`);
        setStyle(li, "--t3f-c", COLOR);
        f.chain.forEach((more, i) => { if (more && i + 1 < f.d) { bg.push("linear-gradient(var(--t3f-c),var(--t3f-c))"); bp.push(`${x(i + 1)}px 0`); } });
        if (!f.last) { bg.push("linear-gradient(var(--t3f-c),var(--t3f-c))"); bp.push(`${x(f.d)}px 0`); }
      } else { setAttr(li, "data-t3f-d", null); li.style.removeProperty("padding-inline-start"); }
      if (f.kids) {
        setAttr(li, "data-t3f-kids", String(f.kids));
        setAttr(li, "data-t3f-shut", f.shut ? "" : null);
        for (const p of ["--t3f-cx", "--t3f-nx"]) li.style.removeProperty(p);
        setStyle(li, "--t3f-n", JSON.stringify(String(f.kids)));
        const hidden = f.shut ? f.below || [] : [], mark = familyMark(hidden.map(nativeKind), hidden.some((k) => k.getAttribute("data-thread-item") === openKey), "Hidden forks");
        setAttr(li, "data-t3f-att", mark && mark.agg); setAttr(li, "data-t3f-in", mark && mark.holdsOpen ? "" : null);
        const row = rowOf(li);
        if (row && (mark || described.has(row))) { setAttr(row, "aria-description", mark && mark.text); if (mark) described.add(row); else described.delete(row); }
      } else { for (const a of ["data-t3f-kids", "data-t3f-shut", "data-t3f-att", "data-t3f-in"]) setAttr(li, a, null); { const row = rowOf(li); if (row && described.has(row)) { row.removeAttribute("aria-description"); described.delete(row); } } for (const p of ["--t3f-cx", "--t3f-nx", "--t3f-n"]) li.style.removeProperty(p); }
      setAttr(li, "data-t3f-hide", f.hidden ? "" : null);
      setAttr(li, "inert", f.hidden || f.merged ? "" : null);
      setAttr(li, "data-t3f-merged", f.merged ? "" : null);
      if (f.gmid) {
        const g = m.g;
        if (g) { bg.push(`linear-gradient(color-mix(in srgb, ${g.color} ${Math.round(g.op * 100)}%, transparent),color-mix(in srgb, ${g.color} ${Math.round(g.op * 100)}%, transparent))`); bp.push(`${g.left}px 0`); }
      }
      setStyle(li, "--t3f-bg", bg.length ? bg.join(",") : "none");
      setStyle(li, "--t3f-bp", bp.length ? bp.join(",") : "0 0");
      setAttr(li, "data-t3f-glast", glast.has(li) ? "" : null);
    }
    for (const li of glast) if (!info.has(li)) { used.add(li); decorated.add(li); setAttr(li, "data-t3f-glast", ""); }
    for (const li of decorated) if (!used.has(li)) { clear(li); decorated.delete(li); }
  }
  function drawMergedHeads(merges) {
    const headNow = new Set();
    for (const [key, li] of merges) {
      const b = document.querySelector(`button[data-sidebar-row="${CSS.escape(key)}"]`), h = b && b.parentElement;
      if (!h) continue;
      headNow.add(h); heads.add(h);
      setAttr(h, "data-t3f-mhead", li.getAttribute("data-thread-item"));
      const name = b.querySelector("span.truncate");
      if (name) { setAttr(name, "data-t3f-status", statusOf(li)); names.add(name); }
      if (!mergedKeys.has(key)) { mergedKeys.add(key); saveMerged(); }
    }
    const countNow = new Set();
    for (const key of [...mergedKeys]) {
      const b = document.querySelector(`button[data-sidebar-row="${CSS.escape(key)}"]`);
      if (!b) continue;
      if (!merges.has(key) && b.getAttribute("aria-expanded") !== "false") { mergedKeys.delete(key); saveMerged(); continue; }
      const cnt = b.querySelector("span.tabular-nums"), n = cnt ? parseInt(cnt.textContent, 10) : NaN;
      if (Number.isFinite(n)) {
        if (!cnt.hasAttribute("data-t3f-count")) setStyle(cnt, "--t3f-fs", getComputedStyle(cnt).fontSize);
        const quiet = (sidebarOwn().all || []).filter((r) => r.group?.id && key.includes(r.group.id) && r.settledOverride !== "settled" && S.idleForks.has(r.environmentId + ":" + r.id)).length;
        setAttr(cnt, "data-t3f-count", String(Math.max(0, n - 1 - quiet))); counts.add(cnt); countNow.add(cnt);
      }
    }
    for (const h of heads) if (!headNow.has(h)) { unHead(h); heads.delete(h); }
    return { headNow, countNow };
  }
  function dressSections() {
    const secNow = new Set();
    const fname = document.querySelector('button[data-sidebar-row^="folder:"] span.truncate'), fcs = fname && getComputedStyle(fname);
    for (const b of document.querySelectorAll('button[data-sidebar-row^="group:"]')) {
      const key = b.getAttribute("data-sidebar-row");
      if (!isSection(key) || !b.parentElement) continue;
      const h = b.parentElement;
      secNow.add(h); setAttr(h, "data-t3f-sec", "");
      if (fcs) { setStyle(h, "--t3f-sfs", fcs.fontSize); setStyle(h, "--t3f-sfw", fcs.fontWeight); setStyle(h, "--t3f-sfc", fcs.color); }
      for (const r of document.querySelectorAll(`[data-sidebar-parent="${CSS.escape(key)}"]`)) {
        const li = r.closest("li[data-thread-item]");
        if (li) { secNow.add(li); setAttr(li, "data-t3f-sec", ""); }
      }
    }
    for (const el of secs) if (!secNow.has(el)) { el.removeAttribute("data-t3f-sec"); for (const p of SEC_PROPS) el.style.removeProperty(p); }
    secs = secNow;
  }
  function hideHomeRows() {
    const homeNow = new Set(), homeGroups = new Set(S.home.map((h) => h.group));
    for (const li of document.querySelectorAll("li[data-thread-item]")) if (isHome(li) || idleRow(li)) homeNow.add(li);
    for (const b of document.querySelectorAll('button[data-sidebar-row^="group:"]')) {
      if (/^group:(settled|snoozed):/.test(b.getAttribute("data-sidebar-row") || "")) continue;
      const sp = b.querySelector("span.truncate");
      if (sp && homeGroups.has(sp.textContent.trim()) && b.parentElement) homeNow.add(b.parentElement);
    }
    for (const el of homeNow) { setAttr(el, "data-t3f-home", ""); setAttr(el, "inert", ""); homeMarked.add(el); }
    for (const el of homeMarked) if (!homeNow.has(el)) { el.removeAttribute("data-t3f-home"); if (!el.hasAttribute("data-t3f-hide") && !el.hasAttribute("data-t3f-merged") && !el.hasAttribute("data-t3f-run") && !el.hasAttribute("data-t3f-hp")) el.removeAttribute("inert"); homeMarked.delete(el); }
  }
  function hideRuns() {
    const runNow = new Set();
    for (const li of document.querySelectorAll("li[data-thread-item]")) if (isRun(li)) runNow.add(li);
    for (const el of runNow) { setAttr(el, "data-t3f-run", ""); setAttr(el, "inert", ""); runMarked.add(el); }
    for (const el of runMarked) if (!runNow.has(el)) { el.removeAttribute("data-t3f-run"); if (!el.hasAttribute("data-t3f-hide") && !el.hasAttribute("data-t3f-merged") && !el.hasAttribute("data-t3f-home") && !el.hasAttribute("data-t3f-hp")) el.removeAttribute("inert"); runMarked.delete(el); }
  }
  function hideProjects() {
    const hpNow = new Set(), fl2 = folderList(), now = Date.now(), straysNow = new Set();
    if (fl2 && S.hideList.length) {
      let cur = null, els = [];
      const flush = () => {
        if (!cur) return;
        const pid = projIds.get(cur);
        const fname = norm((((folderBtn(els[0]) || els[0]).querySelector("span.truncate")) || {}).textContent);
        const stray = S.hideList.some((x) => x.stray && (x.id && pid ? x.id === pid : !!x.name && norm(x.name) === fname))
          || els.some((el) => el.hasAttribute("data-thread-item") && !isAway(el) && !el.hasAttribute("data-t3f-hide") && !el.hasAttribute("data-t3f-merged") &&
            sidebarOwn().byKey?.get(el.dataset.threadItem)?.lineage?.relationshipToParent !== "subagent");
        if (stray) {
          straysNow.add(cur);
          if (!strays.has(cur)) strays.set(cur, now);
          if (now - strays.get(cur) >= 10000) {
            if (!strayLogged.has(cur)) { strayLogged.add(cur); pageLog(`hidden project ${cur.slice(-40)} shown again: it holds a chat in no section`); }
            return;
          }
        }
        for (const el of els) hpNow.add(el);
      };
      for (const li of fl2.children) {
        if (isTail(li)) break;
        const k = secKey(li);
        if (k) { flush(); cur = k.startsWith("folder:") && hiddenFolder(li) ? k : null; els = []; }
        if (cur) els.push(li);
      }
      flush();
    }
    if (fl2 && S.nested.size) {
      let cur = null;
      for (const li of fl2.children) {
        if (isTail(li)) break;
        if (S.nested.has(li)) { cur = S.nested.get(li); hpNow.add(li); continue; }
        if (secKey(li)) cur = null;
        if (cur && cur.parent.getAttribute("aria-expanded") !== "true") hpNow.add(li);
      }
    }
    for (const k of [...strays.keys()]) if (!straysNow.has(k)) { strays.delete(k); if (strayLogged.delete(k)) pageLog(`hidden project ${k.slice(-40)} hidden again`); }
    for (const el of hpNow) { setAttr(el, "data-t3f-hp", ""); setAttr(el, "inert", ""); hpMarked.add(el); }
    for (const el of hpMarked) if (!hpNow.has(el)) { el.removeAttribute("data-t3f-hp"); if (!el.hasAttribute("data-t3f-hide") && !el.hasAttribute("data-t3f-merged") && !el.hasAttribute("data-t3f-home") && !el.hasAttribute("data-t3f-run")) el.removeAttribute("inert"); hpMarked.delete(el); if (S.historyData) queue(); }
  }
  function layout() {
    S.raf = 0;
    if (S.stopped) return;
    try {
      collectQueue();
      S.queueError = false;
    } catch (error) {
      if (!S.queueError) pageLog("Sidebar filters unavailable: " + error);
      S.queueError = true;
      S.queueById.clear();
    }
    refreshIdleForks();
    const nestChanged = readNested();
    try { drawProjectHistory(); S.historyWarning = ""; }
    catch (error) {
      clearProjectHistory();
      if (S.historyWarning !== String(error)) pageLog("Project history unavailable: " + error);
      S.historyWarning = String(error);
    }
    const info = new Map(), lists = new Set(), glast = new Set(), merges = new Map();
    for (const li of document.querySelectorAll("li[data-thread-item]")) if (li.parentElement) lists.add(li.parentElement);
    const openKey = openNow(), splitNow = document.documentElement.classList.contains("t3s-split");
    markCurrent(openKey, splitNow);
    { const fl = folderList(); if (fl) lists.add(fl); }
    const used = new Set(), groupEnds = new Set();
    orderLists(lists, nestChanged, info, merges, glast, used, groupEnds);
    drawLines(info, glast, used, openKey);
    const { headNow, countNow } = drawMergedHeads(merges);
    dressSections();
    hideHomeRows();
    hideRuns();
    hideProjects();
    try { folderProgress(); } catch (error) { const message = String(error && error.message || error); if (message !== lastProgressErr) { lastProgressErr = message; pageLog(`folder progress not drawn: ${message.slice(0, 200)}`); } }
    try { drawHome(); } catch (e) { S.homeSig = ""; const m = String(e && e.message || e); if (m !== lastHomeErr) { lastHomeErr = m; pageLog(`sections not drawn: ${m.slice(0, 200)}`); } }
    for (const s of names) if (!s.isConnected || !headNow.has(s.closest("li"))) { s.removeAttribute("data-t3f-status"); names.delete(s); }
    for (const s of counts) if (!countNow.has(s)) { s.removeAttribute("data-t3f-count"); s.style.removeProperty("--t3f-fs"); counts.delete(s); }
    drawQueue();
    try { drawWorkers(info, groupEnds); S.workerWarning = ""; }
    catch (error) { clearWorkers(); if (S.workerWarning !== String(error)) pageLog("Child rows unavailable: " + error); S.workerWarning = String(error); }
    updateSidebarEdges();
  }
  function statusOf(li) {
    const r = rowOf(li), label = (r && r.getAttribute("aria-label")) || "", t = r && r.querySelector("span[dir]");
    const title = t ? t.textContent.trim() : "";
    if (!title || !label.startsWith(title)) return null;
    const parts = label.slice(title.length).split(", ").map((s) => s.trim()).filter(Boolean);
    return parts.length && STATUSES.has(parts[0]) ? parts[0] : null;
  }
  const names = new Set();
  const counts = new Set();
  const MERGED_KEY = "t3f-merged-groups";
  const mergedKeys = new Set((() => { try { const a = JSON.parse(localStorage.getItem(MERGED_KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; } })());
  const saveMerged = () => { try { localStorage.setItem(MERGED_KEY, JSON.stringify([...mergedKeys])); } catch {} };
  const STATUSES = new Set(["Pending", "Setting up", "Goal", "Working", "Waiting", "Approval", "Input", "Request", "Limited", "Failed", "Woke", "Done", "Connecting", "Reconnecting", "Offline"]);
  const unHead = (h) => h.removeAttribute("data-t3f-mhead");
  const homeMarked = new Set();
  const runMarked = new Set();
  let lastHomeErr = "", lastProgressErr = "";
  const clearHeads = () => { for (const h of heads) unHead(h); heads.clear(); };
  const clearSections = () => { for (const el of secs) { el.removeAttribute("data-t3f-sec"); for (const p of SEC_PROPS) el.style.removeProperty(p); } secs.clear(); };
  const clearHomeMarks = () => { for (const el of homeMarked) { el.removeAttribute("data-t3f-home"); el.removeAttribute("inert"); } homeMarked.clear(); };
  const clearRunMarks = () => { for (const el of runMarked) { el.removeAttribute("data-t3f-run"); el.removeAttribute("inert"); } runMarked.clear(); };
  const clearHiddenMarks = () => { for (const el of hpMarked) { el.removeAttribute("data-t3f-hp"); el.removeAttribute("inert"); } hpMarked.clear(); };
  const clearNames = () => { for (const s of names) s.removeAttribute("data-t3f-status"); names.clear(); };
  const clearCounts = () => { for (const s of counts) { s.removeAttribute("data-t3f-count"); s.style.removeProperty("--t3f-fs"); } counts.clear(); };
  const clearRows = () => { for (const li of decorated) clear(li); decorated.clear(); };
  const clearDescriptions = () => { for (const row of described) row.removeAttribute("aria-description"); described.clear(); };
  const clearCurrent = () => { for (const li of curMarked) li.removeAttribute("data-t3f-cur"); for (const [row, saved] of savedCurrent) restoreCurrent(row, saved); curMarked.clear(); };
  const clearOrder = () => { for (const ul of ordered) for (const li of ul.children) li.style.removeProperty("order"); ordered.clear(); };

  return { clearHeads, clearSections, clearHomeMarks, clearRunMarks, clearHiddenMarks, clearNames, clearCounts,
    clearRows, clearDescriptions, clearCurrent, clearOrder, ordered, layout };
});
