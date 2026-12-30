
part("scheduled", (use) => function mountScheduled(api, undo) {
  if (api.role !== "main") return () => {};
  const { send, scope } = use("kernel"), { keep, close, listen, every, share } = scope(undo), { needs } = use("rules");
  const ORDER = "t3s-sched-order";
  let items = [], sig = "", box = null, inactiveOpen = false;
  let revision = 0;
  const expanded = new Set(), openArchives = new Set();
  const attention = kind => needs(kind) || kind === "limited";
  const detailsOf = task => task.details || task.family.filter(row => row.threadId !== task.threadId);
  const runDate = iso => {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return "Earlier run";
    const date = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()] + " " + (d.getMonth()+1) + "/" + d.getDate();
    return date + (d.getFullYear() === new Date().getFullYear() ? "" : "/" + d.getFullYear());
  };
  const ago = (iso) => {
    const t = Date.parse(iso || "");
    if (!t) return "";
    const s = Math.floor(Math.max(0, Date.now() - t) / 1000);
    if (s < 60) return "now";
    const m = Math.floor(s / 60);
    if (m < 60) return m + "m";
    const h = Math.floor(m / 60);
    return h < 24 ? h + "h" : Math.floor(h / 24) + "d";
  };
  const make = () => {
    const li = document.createElement("li");
    li.id = "t3s-sched";
    li.className = "t3s-sched";
    li.innerHTML = '<div class="t3s-rows" id="t3s-sched-rows" role="group" aria-label="Scheduled"></div>';
    for (const ev of ["pointerdown", "mousedown", "dblclick"]) li.addEventListener(ev, (e) => e.stopPropagation());
    return li;
  };
  let shown = "";
  const dragOn = () => document.documentElement.classList.contains("t3d-dragging");
  const KIND_LABEL = {
    input: ["Input", "text-indigo-600 dark:text-indigo-300"], approval: ["Approval", "text-warning-foreground"], request: ["Request", "text-guest-foreground"],
    limited: ["Limited", "text-warning-foreground"], failed: ["Failed", "text-error-foreground"], done: ["Done", "text-success-foreground"], working: ["Working", "text-info-foreground"],
  };
  const DOT = { attention: ["bg-warning", "needs you"], failed: ["bg-error", "failed"], done: ["bg-success", "done"], working: ["bg-info", "working"] };
  const statusOf = (threadId, fallback) => {
    if (threadId && typeof window.__t3SidebarKind === "function") {
      try { const live = window.__t3SidebarKind(threadId); if (live && KIND_LABEL[live]) {
        if (needs(live)) return live;
        if (needs(fallback) || (fallback === "failed" && live === "done")) return fallback;
        return live;
      } } catch {}
    }
    return fallback && KIND_LABEL[fallback] ? fallback : null;
  };
  const overall = (kinds) => kinds.some(attention) ? "attention"
    : kinds.includes("failed") ? "failed" : kinds.includes("done") ? "done" : kinds.includes("working") ? "working" : null;
  const ordered = () => {
    let want = [];
    try { const saved = JSON.parse(localStorage.getItem(ORDER) || "[]"); if (Array.isArray(saved)) want = saved; } catch {}
    const pos = (it) => { const at = want.indexOf(it.id); return at < 0 ? 1e6 : at; };
    const sorted = items.map((it, at) => ({ it, at })).sort((left, right) => pos(left.it) - pos(right.it) || left.at - right.at).map((entry) => entry.it);
    return sorted;
  };
  const entriesFor = tasks => tasks.flatMap(task => {
    const children = detailsOf(task).map(it => ({
      it, task, kind: it.repeated || (it.shelf && !(it.shelf === "Snoozed" && window.__t3ChatWaits?.(it.threadId))) ? null : statusOf(it.threadId, it.kind)
    }));
    const seen = statusOf(task.threadId, task.kind), live = task.missed && !needs(seen) ? "failed" : seen;
    const kind = task.putAway && needs(live) && !window.__t3ChatWaits?.(task.threadId) ? (task.failed ? "failed" : null) : live;
    return [{ it:task, task, kind, children }, ...children];
  });
  const sidebar = {
    members: new Set(),
    runs: new Set(),
    loaded: false,
    unread: false,
    mood: null,
    ready: () => !!box?.isConnected && !!box.querySelector(".t3s-task, .t3s-inactive")
  };
  share(window, "__t3ScheduledSidebar", sidebar);
  const changed = () => window.dispatchEvent(new Event("t3s-scheduled"));
  const setMood = (entries) => {
    const mood = overall(entries.filter(entry =>
      needs(entry.kind) || (entry.task.enabled && !(entry.it.eventId && entry.kind === "failed"))).map((entry) => entry.kind));
    const dot = mood && items.length ? DOT[mood] : null;
    if (sidebar.mood !== dot) { sidebar.mood = dot; changed(); }
  };
  const draw = () => {
    if (!box) return;
    if (dragOn()) return;
    const rows = box.querySelector(".t3s-rows");
    const here = document.documentElement.classList.contains("t3s-split") ? window.__t3FocusHash || "" : location.hash;
    const tasks = ordered(), all = entriesFor(tasks), roots = all.filter(entry => entry.children);
    const inactive = roots.filter(entry => !entry.it.enabled);
    setMood(all);
    const view = JSON.stringify([here, revision, inactiveOpen, [...expanded], [...openArchives], tasks.map(t => [t.id,ago(t.lastRunAt)]), all.map(e => e.kind)]);
    if (shown === view) return;
    const active = document.activeElement, held = rows.contains(active) && active.closest("[data-focus-key]");
    const part = active?.classList.contains("t3s-disc") ? ".t3s-disc" : active?.classList.contains("t3s-open") ? ".t3s-open" : null;
    const next = [];
    const disclosure = (button, show, toggle) => {
      button.type = "button";
      button.setAttribute("aria-expanded", String(show));
      button.addEventListener("click", e => { e.stopPropagation(); toggle(); });
      button.addEventListener("keydown", e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if ((e.key === "ArrowRight" && !show) || (e.key === "ArrowLeft" && show)) {
          e.preventDefault(); e.stopPropagation(); toggle();
        }
      });
    };
    function append({it, task, kind, children}) {
      const root = !!children, open = expanded.has(task.id);
      const current = !!(it.route && it.route === here && !it.repeated) ||
        !!(root && !open && children.some(entry => entry.it.route && entry.it.route === here));
      const r = document.createElement("div");
      r.dataset.owner = task.id;
      r.dataset.focusKey = root ? task.id : task.id + "/" + (it.eventId || it.key);
      r.dataset.bucket = task.enabled ? "active" : "inactive";
      if (root) { r.dataset.id = task.id; if (it.runKey) r.dataset.runKey = it.runKey; }
      else if (it.key) { r.dataset.key = it.key; r.setAttribute("data-d",""); }
      r.className = "t3s-sr" + (root ? " t3s-task" + (it.enabled ? "" : " off") : " t3s-member") + (current ? " on" : "");
      if (current) r.setAttribute("aria-current","page");
      const titleText = it.at ? runDate(it.at) + (it.title !== task.title ? " · " + it.title : "") : it.title;
      const go = () => {
        if (it.route) send({ t:"open-beside", hash:it.route });
        else if (root) location.hash = "#/settings/scheduled-tasks";
      };
      const archived = !root && (it.shelf === "Archived" || !it.route);
      let target = r;
      if (root && children.length) {
        const disc = document.createElement("button");
        disc.className = "t3s-disc";
        disc.title = (open ? "Hide" : "Show") + " history and helpers for " + task.title + " (" + children.length + ")";
        disc.setAttribute("aria-label",disc.title);
        const toggle = () => {
          if (open) { expanded.delete(task.id); openArchives.delete(task.id); }
          else expanded.add(task.id);
          draw();
        };
        disclosure(disc, open, toggle);
        target = document.createElement("button");
        target.type = "button"; target.className = "t3s-open";
        r.tabIndex = -1;
        r.append(target,disc);
        r.addEventListener("keydown", e => {
          if (e.target === r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go(); }
        });
        r.addEventListener("keydown", e => {
          if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          if ((e.key === "ArrowRight" && !open) || (e.key === "ArrowLeft" && open)) {
            e.preventDefault(); e.stopPropagation(); toggle();
          }
        });
        if (!open) {
          const urgent = children.find(e => needs(e.kind)) || children.find(e => attention(e.kind));
          if (urgent && !needs(kind)) kind = urgent.kind;
          else if (!attention(kind) && children.some(e => !e.it.eventId && e.kind === "failed")) kind = "failed";
        }
      } else if (archived) {
        r.classList.add("t3s-archived");
      } else {
        r.setAttribute("role","button"); r.tabIndex = 0;
        r.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
        });
      }
      const name = document.createElement("span"); name.className = "t3s-st"; name.textContent = titleText;
      target.append(name);
      const note = root ? (!task.enabled ? "Off" : it.archived ? "Archived" : !kind ? ago(it.lastRunAt) : "") : archived ? "" : it.shelf || "";
      if (kind) {
        const status = document.createElement("span");
        status.className = "t3s-sk " + KIND_LABEL[kind][1]; status.textContent = KIND_LABEL[kind][0];
        target.append(status);
      }
      if (note) { const meta = document.createElement("span"); meta.className = "t3s-sm"; meta.textContent = note; target.append(meta); }
      target.setAttribute("aria-label",[titleText,kind && KIND_LABEL[kind][0],note].filter(Boolean).join(", "));
      target.setAttribute("aria-description", root ? (it.route ? (it.missed ? "Last attempt failed. Open the most recent chat" : "Open the latest run") :
        "Open Scheduled tasks") : [it.title, it.at && new Date(it.at).toLocaleString(), it.repeated && "Shared chat",it.shelf].filter(Boolean).join(" · "));
      if (!archived) r.addEventListener("click", go);
      if (!root && it.key) r.addEventListener("contextmenu", event => {
        if (!window.__t3forkTree?.scheduledMenu) return;
        event.preventDefault(); event.stopPropagation();
        window.__t3forkTree.scheduledMenu(it.key, it.title, event);
      });
      next.push(r);
      if (!root || !open) return;
      const archivedRuns = [];
      for (const entry of children) {
        if (entry.it.shelf === "Archived") archivedRuns.push(entry);
        else append(entry);
      }
      if (!archivedRuns.length) return;
      const showDates = openArchives.has(task.id);
      const archive = document.createElement("button");
      archive.className = "t3s-sr t3s-member t3s-archive-toggle";
      archive.dataset.owner = task.id;
      archive.dataset.bucket = r.dataset.bucket;
      archive.dataset.focusKey = "archive:" + task.id;
      const count = document.createElement("span");
      count.className = "t3f-total";
      count.textContent = " (" + archivedRuns.length + ")";
      const caret = document.createElement("span");
      caret.className = "t3f-caret";
      caret.setAttribute("aria-hidden", "true");
      archive.append("Archived", count, caret);
      archive.setAttribute("aria-label", archive.textContent + " · " + task.title);
      disclosure(archive, showDates, () => {
        if (showDates) openArchives.delete(task.id);
        else openArchives.add(task.id);
        draw();
      });
      next.push(archive);
      if (showDates) archivedRuns.forEach(append);
    }
    roots.filter(entry => entry.it.enabled).forEach(append);
    if (inactive.length) {
      const button = document.createElement("button");
      button.className = "t3s-inactive"; button.dataset.focusKey = "inactive";
      button.textContent = "Inactive";
      const count = document.createElement("span"); count.textContent = String(inactive.length); button.append(count);
      const asking = inactiveOpen ? 0 : new Set(inactive.flatMap(entry => [entry, ...entry.children]).filter(entry => needs(entry.kind)).map(entry => entry.it.threadId)).size;
      if (asking) { count.textContent = `${asking} needs you \u00b7 ${inactive.length}`; count.className = "text-warning-foreground"; }
      disclosure(button,inactiveOpen,() => { inactiveOpen = !inactiveOpen; draw(); });
      next.push(button);
      if (inactiveOpen) inactive.forEach(append);
    }
    rows.replaceChildren(...next);
    sidebar.members = new Set(tasks.flatMap(task => task.family.map(row => row.threadId)));
    sidebar.runs = new Set(all.filter(entry => entry.it.route && (entry.children || entry.it.eventId)).map(entry => entry.it.threadId));
    shown = view;
    if (held) {
      const same = next.find(row => row.dataset.focusKey === held.dataset.focusKey);
      const fallback = next.find(row => row.dataset.id === held.dataset.owner);
      const inner = (row) => row && ((part && row.querySelector(part)) || row.querySelector(".t3s-open") || row);
      const target = inner(same) || inner(fallback) || rows.querySelector(".t3s-task .t3s-open, .t3s-task[tabindex='0']") || rows.querySelector(".t3s-inactive") || document.querySelector(".t3q [data-mode=scheduled]");
      target?.focus({preventScroll:true});
    }
  };
  const place = () => {
    if (dragOn()) return;
    const first = document.querySelector('button[data-sidebar-row^="folder:"]');
    const li = first && first.closest("li");
    if (!li || !li.parentElement) { if (box) box.remove(); return; }
    if (!box) { box = make(); shown = ""; draw(); }
    if (box.nextElementSibling !== li || box.parentElement !== li.parentElement) {
      const held = box.contains(document.activeElement) ? document.activeElement : null;
      li.parentElement.insertBefore(box, li);
      if (held && held.isConnected && document.activeElement !== held) held.focus({ preventScroll: true });
    }
  };
  keep(() => { delete api.updateScheduled; if (box) box.remove(); box = null; });
  api.updateScheduled = (list) => {
    sidebar.unread = list === null;
    changed();
    if (sidebar.unread) return;
    const s = JSON.stringify(list);
    if (s === sig) return;
    sig = s;
    sidebar.loaded = true;
    revision++;
    items = list;
    for (const id of openArchives) {
      const task = items.find(item => item.id === id);
      if (!task || !detailsOf(task).some(row => row.shelf === "Archived")) openArchives.delete(id);
    }
    place();
    draw();
  };
  every(() => { place(); if (!dragOn()) draw(); }, 500);
  every(draw, 60000);
  const onOrder = (e) => {
    const keys = e && e.detail;
    if (Array.isArray(keys)) {
      const moved = new Set(keys);
      if (moved.size !== keys.length || items.filter(t => moved.has(t.id)).length !== keys.length) { draw(); return; }
      let i = 0;
      const order = ordered().map(task => moved.has(task.id) ? keys[i++] : task.id);
      try { localStorage.setItem(ORDER, JSON.stringify(order)); } catch {}
    }
    draw();
  };
  listen(window, "t3s-sched-order", onOrder);
  const onFocusPane = () => draw();
  listen(window, "t3split-focus", onFocusPane);
  let lastHash = location.hash;
  every(() => { if (location.hash !== lastHash) { lastHash = location.hash; draw(); } }, 300);
  return close;
});
