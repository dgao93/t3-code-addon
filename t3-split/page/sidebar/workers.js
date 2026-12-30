
part("sidebar/workers", (use) => (S) => {
  const { send } = use("kernel"), options = use("options");
  const { INDENT, MAX, COLOR, rowOf, shelved, px, setStyle, setAttr, openNow, needsReply } = S;

  function refreshIdleForks() {
    if (!options.isOn(window.__t3split?.options, "hideIdleForks")) { S.idleForks = new Set(); return; }
    if (!Array.isArray(S.queueSnapshot)) return;
    const busy = new Set(), idle = new Set();
    const keepBranch = (env, id) => {
      const path = new Set();
      while (id && !path.has(id)) {
        path.add(id);
        busy.add(env + ":" + id);
        id = S.forks[id];
      }
    };
    for (const item of S.workerRows) {
      keepBranch(item.env, item.parent);
      keepBranch(item.env, item.id);
    }
    for (const item of S.queueSnapshot) {
      if (!S.forks[item.id]) continue;
      const kind = S.queueById.get(item.id)?.kind;
      if (item.open || needsReply(kind) || kind === "working") keepBranch(item.env, item.id);
      else idle.add(item.env + ":" + item.id);
    }
    for (const key of busy) idle.delete(key);
    S.idleForks = idle;
  }
  const idleRow = li => !shelved(li) && S.idleForks.has(li.dataset.threadItem);
  const workerLists = new Map();
  function focusVisibleParent(row) {
    const seen = new Set();
    while (row && !seen.has(row)) {
      seen.add(row);
      if (row.isConnected && !row.closest("[inert],[data-t3f-home],[data-t3f-hide]") && row.getClientRects().length) {
        (rowOf(row) || row.querySelector(".t3s-open, button[data-sidebar-row], button") || row).focus({preventScroll:true});
        return;
      }
      const key = row.dataset.threadItem || row.dataset.key || "";
      const parent = S.forks[key.slice(key.indexOf(":") + 1)];
      if (!parent) return;
      const wanted = key.slice(0,key.indexOf(":")+1) + parent;
      row = [...document.querySelectorAll(".t3f-hr[data-key],li[data-thread-item],[data-t3f-mhead]")]
        .find(r => (r.dataset.key || r.dataset.threadItem || r.dataset.t3fMhead) === wanted && !seen.has(r));
    }
  }
  function removeWorkerList(box) {
    if (box.contains(document.activeElement)) focusVisibleParent(box._anchor);
    box.remove();
  }
  function clearWorkers() {
    for (const list of workerLists.values()) removeWorkerList(list);
    workerLists.clear();
  }
  function drawWorkers(info, groupEnds) {
    if (S.dragging || S.renaming || S.stopped) return;
    if (!S.workerRows.length) { clearWorkers(); return; }
    const groups = new Map(), used = new Set(), current = openNow(), anchors = new Map();
    const keyOf = row => row.dataset.t3fMhead || row.dataset.key || row.dataset.threadItem || row.dataset.runKey;
    const selector = ".t3s-task[data-run-key],.t3f-hr[data-key],li[data-thread-item],[data-t3f-mhead],.t3s-member[data-key]";
    for (const row of document.querySelectorAll(selector)) {
      if (shelved(row) || row.closest("[inert],[data-t3f-hide],[data-t3f-home],[data-t3f-run],[data-t3f-hp],[data-t3f-merged]")) continue;
      const key = keyOf(row);
      if (key && !anchors.has(key)) anchors.set(key, row);
    }
    for (const item of S.workerRows) {
      const key = item.env + ":" + item.parent;
      const child = anchors.get(item.env + ":" + item.id);
      if (item.kind === "fork" && child && (child.matches("[data-d],[data-t3f-d],.t3s-member") ||
          anchors.get(key)?.hasAttribute("data-t3f-mhead"))) continue;
      if (!groups.has(key)) groups.set(key, new Map());
      groups.get(key).set(item.id, item);
    }
    const placed = new Set(), drawings = [];
    for (const [key, row] of anchors) {
      if (!groups.has(key) || row.matches("[data-t3f-shut],[aria-expanded=false]")) continue;
      const entries = [];
      const parentTree = info.get(row) || row._t3f;
      const forksFollow = row.hasAttribute("data-t3f-kids") || row.classList.contains("kids");
      function addChildren(parent, depth, lines) {
        const group = groups.get(parent);
        if (!group) return;
        const visible = [...group.values()].filter(item => {
          const id = item.env + ":" + item.id;
          return id !== key && !placed.has(id);
        });
        let position = 0;
        for (const item of visible) {
          const childKey = item.env + ":" + item.id;
          const more = ++position < visible.length || (depth === 0 && forksFollow);
          placed.add(childKey);
          entries.push({item,depth,lines,more});
          if (!anchors.has(childKey)) addChildren(childKey, Math.min(MAX,depth+1), lines.concat(more).slice(0,MAX));
        }
      }
      addChildren(key,0,[]);
      if (!entries.length) continue;
      used.add(key);
      let box = workerLists.get(key);
      if (!box) {
        box = document.createElement(row.tagName === "LI" ? "li" : "div");
        box.className = "t3w-list";
        box.setAttribute("role", "group");
        box.setAttribute("aria-label", "Active child sessions");
        workerLists.set(key, box);
      }
      box._anchor = row;
      const base = Number(row.dataset.t3fD || row.style.getPropertyValue("--d")) || (row.classList.contains("t3s-member") ? 1 : 0);
      const origin = info.get(parentTree?.root)?.branchStart;
      drawings.push({ box, row, base, entries, origin, parentTree });
      if (box.style.order !== row.style.order) box.style.order = row.style.order;
      setAttr(box, "data-t3q-scratch", row.hasAttribute("data-t3q-scratch") ? "" : null);
      const prior = new Map([...box.children].map(el => [el.dataset.worker, el]));
      let at = 0;
      for (const {item} of entries) {
        let button = prior.get(item.id);
        if (!button) {
          button = document.createElement("button");
          button.type = "button";
          button.dataset.worker = item.id;
          button.append(document.createElement("span"), document.createElement("small"));
          button.addEventListener("click", event => {
            event.preventDefault(); event.stopPropagation();
            const live = button._worker;
            if (!button.isConnected || !S.workerRows.includes(live) || keyOf(box._anchor) !== key) return;
            const hash = "#/" + live.env + "/" + encodeURIComponent(live.id);
            send({ t: "open-beside", hash });
          });
        }
        button._worker = item;
        const title = item.title || "Child session";
        const status = item.pending ? "Needs you" : item.status === "running" ? "Working" : item.status === "waiting" ? "Waiting" : "Starting";
        if (button.firstChild.textContent !== title) button.firstChild.textContent = title;
        if (button.lastChild.textContent !== status) button.lastChild.textContent = status;
        const tip = title + (item.via ? " \u00b7 via " + item.via : "") + (item.readOnly ? " \u00b7 Read only" : "");
        setAttr(button, "title", tip);
        setAttr(button, "aria-label", tip + ", " + status);
        setAttr(button, "aria-current", current === item.env + ":" + item.id ? "page" : null);
        setAttr(button, "data-needs", item.pending ? "" : null);
        if (box.children[at] !== button) box.insertBefore(button, box.children[at] || null);
        prior.delete(item.id);
        at++;
      }
      for (const old of prior.values()) {
        if (old === document.activeElement) focusVisibleParent(row);
        old.remove();
      }
      if (row.nextElementSibling !== box) row.after(box);
    }
    for (const [key, box] of workerLists) if (!used.has(key)) {
      removeWorkerList(box); workerLists.delete(key);
    }
    const dpr = window.devicePixelRatio || 1;
    for (const drawing of drawings) {
      const { box, row, parentTree } = drawing;
      drawing.left = box.getBoundingClientRect().left;
      if (drawing.origin == null && row.matches("li[data-thread-item]")) {
        const target = rowOf(row);
        if (target) {
          const pad = px(getComputedStyle(row).paddingInlineStart) + px(getComputedStyle(target).paddingInlineStart);
          if (pad) drawing.origin = pad + 4;
        }
      }
      if (!groupEnds.has(row) && !row.matches("[data-t3f-glast],[data-t3f-sec]")) {
        const rail = row.querySelector(":scope > span[aria-hidden]");
        if (rail && (parentTree?.gmid || rail.querySelector(":scope > span.w-px"))) {
          const style = getComputedStyle(rail);
          if (style.display !== "none" && style.visibility !== "hidden" && style.color && style.opacity !== "0") {
            drawing.groupLine = { x:px(style.left), color:style.color, opacity:style.opacity || "1" };
          }
        }
      }
    }
    for (const { box, row, base, entries, origin = 40, parentTree, left, groupLine } of drawings) {
      setAttr(box, "data-group-line", groupLine ? "" : null);
      if (groupLine) {
        setStyle(box, "--t3w-group-x", groupLine.x + "px");
        setStyle(box, "--t3w-group-color", groupLine.color);
        setStyle(box, "--t3w-group-opacity", groupLine.opacity);
      }
      const indent = level => origin + level * INDENT;
      const column = level => (Math.round((left + indent(level)) * dpr) / dpr - left) + "px";
      const inherited = [];
      if (parentTree?.d) {
        parentTree.chain.forEach((on,i) => { if (on && i + 1 < base) inherited.push(column(i)); });
        if (!parentTree.last) inherited.push(column(base - 1));
      } else if (row.classList.contains("t3s-member") && box.nextElementSibling?.matches(".t3s-member")) {
        inherited.push(column(0));
      }
      setStyle(box, "--t3f-w", (1 / dpr) + "px");
      setStyle(box, "--t3f-c", COLOR);
      entries.forEach(({ depth, lines, more }, index) => {
        const button = box.children[index];
        const level = Math.min(base + depth, MAX - 1);
        const stems = inherited.slice();
        lines.forEach((on,i) => { if (on && base + i < level) stems.push(column(base + i)); });
        if (more) stems.push(column(level));
        setStyle(button, "--t3w-start", indent(level) + "px");
        setStyle(button, "--t3f-ex", column(level));
        setStyle(button, "--t3f-bg", stems.map(() => "linear-gradient(var(--t3f-c),var(--t3f-c))").join(",") || "none");
        setStyle(button, "--t3f-bp", stems.map(x => x + " 0").join(",") || "0 0");
      });
    }
  }

  return { refreshIdleForks, idleRow, clearWorkers, drawWorkers };
});
