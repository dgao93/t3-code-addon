
part("sidebar/order", (use) => (S) => {
  const { threadOf, rowOf, projIds, projIdOf, historyIds, hiddenFolder, loadJson, folderBtn, folderList, secKey,
    isTail } = S;

  const SEC_ORDER = "t3f-section-order", ROW_ORDER = "t3f-home-order", FOLDER_ROWS = "t3f-folder-row-order";
  S.secOrder = loadJson(SEC_ORDER, []); if (!Array.isArray(S.secOrder)) S.secOrder = [];
  let rowOrder = loadJson(ROW_ORDER, {});
  let folderRows = loadJson(FOLDER_ROWS, {});
  const nestKeys = new Map();
  function readNested() {
    const was = S.nested.size;
    S.nested = new Map(); nestKeys.clear();
    const list = folderList();
    if (!list || !S.nestUnder.size) return was > 0;
    const heads = new Map();
    for (const li of list.children) {
      if (isTail(li)) break;
      const b = folderBtn(li);
      if (!b) continue;
      const key = b.getAttribute("data-sidebar-row");
      let id = projIds.get(key);
      if (!id) { id = projIdOf(b); if (id) projIds.set(key, id); }
      if (id) heads.set(id, { li, b, key, id });
    }
    for (const [id, h] of heads) {
      const p = heads.get(S.nestUnder.get(id));
      if (!p || h.b.getAttribute("aria-expanded") !== "true" || hiddenFolder(p.li) || hiddenFolder(h.li)) continue;
      S.nested.set(h.li, { key: h.key, id, parentKey: p.key, parent: p.b });
      nestKeys.set(h.key, p.key);
    }
    return was > 0 || S.nested.size > 0;
  }
  const nestedIds = (key) => [...S.nested.values()].filter((n) => n.parentKey === key).map((n) => n.id);
  const folderIds = (button, env) => { const ids = historyIds(button, env); return ids.length ? [...new Set([...ids, ...nestedIds(button.dataset.sidebarRow)])].sort() : ids; };
  function foldNested(seq) {
    if (!S.nested.size) return seq;
    const { prefix, secs, tail } = partition(seq, true);
    const taken = new Set();
    for (const [li, n] of S.nested) {
      const from = secs.find((x) => x.els[0] === li), to = secs.find((x) => x.key === n.parentKey);
      if (!from || !to) continue;
      taken.add(from);
      const { head, blocks, foot } = rowBlocks(to);
      const own = rowBlocks(from), rows = [...own.blocks.flatMap((b) => b.els), ...own.head.slice(1)];
      to.els = [head[0], li, ...(blocks.length ? head.slice(1) : []), ...blocks.flatMap((b) => b.els), ...rows, ...(blocks.length ? [] : head.slice(1)), ...own.foot, ...foot];
    }
    return [...prefix, ...secs.filter((x) => !taken.has(x)).flatMap((x) => x.els), ...tail];
  }
  function partition(seq, asDrawnByT3) {
    const prefix = [], secs = [], tail = [];
    let cur = null, inTail = false;
    for (const li of seq) {
      if (!inTail && isTail(li)) inTail = true;
      if (inTail) { tail.push(li); continue; }
      const k = !asDrawnByT3 && S.nested.has(li) ? null : secKey(li);
      if (k) { cur = { key: k, els: [li] }; secs.push(cur); } else if (cur) cur.els.push(li); else prefix.push(li);
    }
    return { prefix, secs, tail };
  }
  function rowBlocks(sec) {
    const head = [], blocks = [], foot = [];
    for (const li of sec.els) {
      if (li.classList.contains("t3w-list") && blocks.length) {
        blocks[blocks.length - 1].els.push(li); continue;
      }
      const r = rowOf(li), par = (r && r.getAttribute("data-sidebar-parent")) || "";
      if (!li.hasAttribute("data-thread-item")) {
        const g = li.querySelector(':scope button[data-sidebar-row^="group:"]'), gk = g && g.getAttribute("data-sidebar-row");
        if (gk && !li.hasAttribute("data-t3f-home") && !li.hasAttribute("data-t3f-hide")) { blocks.push({ key: gk, els: [li], group: gk }); continue; }
        if (gk && blocks.length) { blocks[blocks.length - 1].els.push(li); continue; }
        (blocks.length ? foot : head).push(li); continue;
      }
      const cur = blocks[blocks.length - 1];
      if (cur && cur.group && par === cur.group) { cur.els.push(li); continue; }
      const top = (!par || par === sec.key || nestKeys.get(par) === sec.key) && !li.hasAttribute("data-t3f-d") && !li.hasAttribute("data-t3f-home") && !li.hasAttribute("data-t3f-hide") && !li.hasAttribute("data-t3f-run");
      if (top) blocks.push({ key: threadOf(li), els: [li] }); else if (blocks.length) blocks[blocks.length - 1].els.push(li); else head.push(li);
    }
    return { head, blocks, foot };
  }
  function byRank(items, saved) {
    const rank = new Map(saved.map((k, i) => [k, i]));
    let last = -1;
    const ranked = items.map((it, i) => { const r = rank.has(it.key) ? rank.get(it.key) : last + 0.5; if (rank.has(it.key)) last = r; return { it, r, i }; });
    ranked.sort((a, b) => a.r - b.r || a.i - b.i);
    return ranked.map((x) => x.it);
  }
  function orderSections(seq) {
    const anyRows = Object.keys(folderRows).length > 0;
    if (!S.secOrder.length && !anyRows) return null;
    const { prefix, secs, tail } = partition(seq);
    if (anyRows) for (const sec of secs) {
      const saved = folderRows[sec.key];
      if (!Array.isArray(saved) || !saved.length) continue;
      const { head, blocks, foot } = rowBlocks(sec);
      sec.els = [...head, ...byRank(blocks, saved).flatMap((b) => b.els), ...foot];
    }
    if (!S.secOrder.length) return [...prefix, ...secs.flatMap((x) => x.els), ...tail];
    const rank = new Map(S.secOrder.map((k, i) => [k, i]));
    for (const section of secs) {
      if (!section.key.startsWith("home:")) continue;
      const keys = groupKeys(section.key.slice(5));
      const storedKey = keys.find(key => Number.isInteger(sectionRanks[key]));
      if (!rank.has(section.key) && storedKey) rank.set(section.key, sectionRanks[storedKey]);
      else if (rank.has(section.key) && keys.some(key => sectionRanks[key] !== rank.get(section.key))) {
        for (const key of keys) sectionRanks[key] = rank.get(section.key);
        try { localStorage.setItem("t3f-section-ranks", JSON.stringify(sectionRanks)); } catch {}
      }
    }
    let last = -1;
    const ranked = secs.map((sec, i) => { const r = rank.has(sec.key) ? rank.get(sec.key) : last + 0.5; if (rank.has(sec.key)) last = r; return { sec, r, i }; });
    ranked.sort((a, b) => a.r - b.r || a.i - b.i);
    return [...prefix, ...ranked.flatMap((x) => x.sec.els), ...tail];
  }
  const insertMoved = (full, keys, id, maxAt) => {
    if (!Array.isArray(full) || !full.length) return keys;
    const out = full.filter((k) => k !== id), at = keys.indexOf(id), next = keys[at + 1], prev = keys[at - 1];
    let i = next != null ? out.indexOf(next) : -1;
    if (i < 0) { const j = prev != null ? out.indexOf(prev) : -1; i = j >= 0 ? j + 1 : out.length; }
    if (Number.isFinite(maxAt)) i = Math.min(i, maxAt);
    out.splice(i, 0, id);
    return out;
  };
  const mergeOrder = (saved, keys) => {
    if (!Array.isArray(saved) || !saved.length) return keys;
    const vis = new Set(keys), q = keys.slice(), out = [];
    for (const k of saved) out.push(vis.has(k) ? q.shift() : k);
    return out.concat(q).filter((k) => k !== undefined);
  };
  const sortedFolder = () => { const ul = folderList(); return ul ? [...ul.children].sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0)) : []; };
  const groupKeys = (g) => [...new Set(S.home.filter((h) => h.group === g && h.gobj && typeof h.gobj.id === "string").map((h) => "id:" + h.gobj.id))];
  const sectionRanks = Object.assign({}, loadJson("t3f-section-ranks", {}));
  const hasKey = (store, key) => Object.prototype.hasOwnProperty.call(store, key);
  const savedFor = (store, g) => { if (hasKey(store, g)) return store[g]; for (const key of groupKeys(g)) if (hasKey(store, key)) return store[key]; return undefined; };
  const saveFor = (store, g, value) => { for (const key of [g, ...groupKeys(g)]) { if (value === undefined) delete store[key]; else store[key] = value; } };

  return { SEC_ORDER, ROW_ORDER, FOLDER_ROWS, rowOrder, folderRows, nestKeys, readNested, nestedIds, folderIds,
    foldNested, partition, rowBlocks, orderSections, insertMoved, mergeOrder, sortedFolder, groupKeys, sectionRanks,
    savedFor, saveFor };
});
