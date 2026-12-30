
part("sidebar/rows", (use) => (S) => {
  const W = window;
  const t3 = use("t3");
  const { later } = S;

  const scratchKey = "folder:\0no-project";
  const isScratchKey = key => key === scratchKey || key === "folder:\ufffdno-project";
  const threadOf = (li) => { const k = li.getAttribute("data-thread-item") || ""; const i = k.indexOf(":"); return i >= 0 ? k.slice(i + 1) : k; };
  const localOf = (key) => { const at = String(key || "").indexOf(":"); return at < 0 || key.slice(0, at) !== S.hereEnv ? key : key.slice(at + 1); };
  const localId = (li) => localOf(li.getAttribute("data-thread-item"));
  const rowOf = (li) => li.querySelector(":scope > [data-sidebar-row], :scope > * > [data-sidebar-row]") || li.querySelector("[data-sidebar-row]");
  const shelved = (li) => /^(settled|snoozed)$/.test(li.getAttribute("data-sidebar-section") || "");
  const isHome = (li) => li.hasAttribute("data-thread-item") && S.homeIds.has(localId(li)) && !shelved(li);
  const scheduledHere = id => S.runs.has(id) && W.__t3ScheduledSidebar?.ready() && W.__t3ScheduledSidebar.members.has(id);
  const isRun = (li) => li.hasAttribute("data-thread-item") && li.getAttribute("data-sidebar-section") === "active" && scheduledHere(localId(li));
  const isAway = (li) => isHome(li) || isRun(li) || S.idleRow(li);
  function setHiddenList(list) {
    S.hideSent = JSON.stringify(list);
    S.hideList = list.filter((x) => !x.under);
    S.nestUnder = new Map(list.filter((x) => x.under).map((x) => [x.id, x.under]));
  }
  const projIds = new Map();
  const projectOf = (b) => t3.above(b, ({ memoizedProps: p }) => {
    const g = p && typeof p === "object" ? (p.group || p.project) : null;
    return g && typeof g === "object" && typeof g.id === "string" && "workspaceRoot" in g ? g : undefined;
  }, 8) ?? null;
  const projIdOf = (b) => projectOf(b)?.id ?? null;
  const projRefOf = (b) => { const g = projectOf(b); return g && typeof g.environmentId === "string" ? { id: g.id, env: g.environmentId } : null; };
  function historyIds(button, env) {
    const group = projectOf(button), ids = new Set();
    if (group) for (const project of [group, ...(group.memberProjects || []), ...(group.memberProjectRefs || [])]) {
      const id = project?.projectId || project?.id;
      if (id && project.environmentId === env) ids.add(id);
    }
    return [...ids].sort();
  }
  const hiddenFolder = (li) => {
    const b = folderBtn(li);
    if (!b) return false;
    const key = b.getAttribute("data-sidebar-row");
    let id = projIds.get(key);
    if (!id) { id = projIdOf(b); if (id) projIds.set(key, id); }
    const name = norm((b.querySelector("span.truncate") || {}).textContent);
    return S.hideList.some(x => x.auto ? !!id && x.id === id && x.members?.length && x.members.every(scheduledHere)
      : x.id && id ? x.id === id : !!x.name && norm(x.name) === name);
  };
  const pageLog = (m) => console.debug("__t3f-log " + m);
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const setStyle = (el, prop, val) => { if (el.style.getPropertyValue(prop) !== val) el.style.setProperty(prop, val); };
  const setAttr = (el, a, v) => { if (v == null) { if (el.hasAttribute(a)) el.removeAttribute(a); } else if (el.getAttribute(a) !== v) el.setAttribute(a, v); };
  const norm = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
  const loadJson = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v && typeof v === "object" ? v : d; } catch { return d; } };
  const folderBtn = (li) => li.querySelector(':scope > button[data-sidebar-row^="folder:"]:not([data-sidebar-row$=":more"])') || (li.classList.contains("group/project-folder") ? li.querySelector('button[data-sidebar-row^="folder:"]:not([data-sidebar-row$=":more"])') : null);
  function folderList() { const b = document.querySelector('button[data-sidebar-row^="folder:"]'); const li = b && b.closest("li"); return li ? li.parentElement : null; }
  function secKey(li) {
    if (li.classList.contains("t3f-home")) return "home:" + (li.getAttribute("data-group") || "");
    if (li.classList.contains("t3s-sched")) return "sched";
    if (!li.hasAttribute("data-thread-item")) { const b = folderBtn(li); if (b) return b.getAttribute("data-sidebar-row"); }
    return null;
  }
  const isTail = (li) => !!li.querySelector(':scope > [data-sidebar-row^="shelf:"], :scope [data-sidebar-row^="shelf:"]');
  const pause = (ms) => new Promise((resolve) => later(resolve, ms));
  const openNow = () => keyOfHash(document.documentElement.classList.contains("t3s-split") ? W.__t3FocusHash || "" : location.hash);
  const keyOfHash = (hash) => { const match = /^#\/([^/?#]+)\/([^/?#]+)/.exec(String(hash || "")); if (!match) return null; try { return `${decodeURIComponent(match[1])}:${decodeURIComponent(match[2])}`; } catch { return null; } };
  function t3Rows() { const m = new Map(); for (const li of document.querySelectorAll("li[data-thread-item]")) m.set(localId(li), li); return m; }
  const toast = (m) => { try { if (W.__t3split && W.__t3split.toast) W.__t3split.toast(m); } catch {} };
  const timestamp = value => Date.parse(value || "") || 0;
  const inSidebar = (n) => { const el = n && (n.nodeType === 1 ? n : n.parentElement); return !!(el && el.closest && el.closest('[data-sidebar="content"],[data-sidebar="sidebar"],[data-slot="sidebar-content"]')); };

  return { isScratchKey, threadOf, localOf, localId, rowOf, shelved, isHome, scheduledHere, isRun, isAway,
    setHiddenList, projIds, projIdOf, projRefOf, historyIds, hiddenFolder, pageLog, px, setStyle, setAttr, norm,
    loadJson, folderBtn, folderList, secKey, isTail, pause, openNow, keyOfHash, t3Rows, toast, timestamp, inSidebar };
});
