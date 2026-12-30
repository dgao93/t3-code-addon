
part("sidebar/status", (use) => (S) => {
  const { threadOf, rowOf, projIdOf, projRefOf, setAttr, timestamp, sidebarOwn, recordOf, failedAt, wokeEarly } = S;

  const KIND_ICON = { "lucide-circle-dashed": "working", "lucide-circle-dot-dashed": "waiting", "lucide-unplug": "connection", "lucide-user-round": "request", "lucide-shield-question-mark": "approval", "lucide-alarm-clock": "woke" };
  const KIND = {
    working: ["Working", "text-info-foreground"], waiting: ["Waiting", "text-muted-foreground"], approval: ["Approval", "text-warning-foreground"],
    input: ["Input", "text-indigo-600 dark:text-indigo-300"], request: ["Request", "text-guest-foreground"], limited: ["Limited", "text-warning-foreground"],
    failed: ["Failed", "text-error-foreground"], woke: ["Woke", "text-warning-foreground"], done: ["Done", "text-success-foreground"], connection: ["Offline", "text-muted-foreground"],
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const t3Ago = (iso) => {
    const t = Date.parse(iso || ""); if (!t) return "";
    const s = Math.floor(Math.max(0, Date.now() - t) / 1000); if (s < 60) return "now";
    const m = Math.floor(s / 60); if (m < 60) return m + "m";
    const hr = Math.floor(m / 60); return hr < 24 ? hr + "h" : Math.floor(hr / 24) + "d";
  };
  const rowTime = (th) => {
    let best = null, bt = -Infinity;
    for (const v of [th.latestUserMessageAt, th.latestRun && th.latestRun.requestedAt, th.latestRun && th.latestRun.startedAt, th.latestRun && th.latestRun.completedAt]) { const x = Date.parse(v || ""); if (v && !Number.isNaN(x) && x > bt) { best = v; bt = x; } }
    return best || th.updatedAt || null;
  };
  function kindOf(st) {
    if (!st) return null;
    const svg = st.querySelector("svg");
    if (!svg) return /\bPending\b/.test(st.textContent) ? "pending" : null;
    for (const k in KIND_ICON) if (svg.classList.contains(k)) return KIND_ICON[k];
    const c = (svg.closest("span, button") || st).getAttribute("class") || "";
    return /indigo/.test(c) ? "input" : /text-error-foreground/.test(c) ? "failed" : /text-success-foreground/.test(c) ? "done" : /text-warning-foreground/.test(c) ? "limited" : null;
  }
  function recordKind(th) {
    if (!th) return null;
    const req = th.source && th.source.pendingRuntimeRequest;
    if (th.hasPendingApprovals || (req != null && req.kind !== "user_input")) return "approval";
    if (th.hasPendingUserInput || (req && req.kind === "user_input")) return "input";
    if (th.pendingSubagentRequest != null || (th.pendingGuestMessageCount ?? 0) > 0) return "request";
    if (failedAt(th) !== undefined) return "failed";
    return th.latestRun && /^(preparing|starting|running)$/.test(th.latestRun.status || "") ? "working" : null;
  }
  const kindFor = (h, st) => st ? kindOf(st) : recordKind(recordOf(h.env, h.id)) || (h.busy ? "working" : null);
  const nativeKind = (li) => {
    const row = rowOf(li), slot = row && row.querySelector("span.ml-auto");
    if (slot?.firstElementChild) return kindOf(slot.firstElementChild);
    const key = li.getAttribute("data-thread-item") || "";
    return recordKind(recordOf(key.slice(0, Math.max(0, key.indexOf(":"))), threadOf(li)));
  };
  const iconFor = (kind) => {
    for (const cls in KIND_ICON) if (KIND_ICON[cls] === kind) { const found = document.querySelector(`li[data-thread-item] span.ml-auto svg.${cls}`); return found ? found.outerHTML : ""; }
    return "";
  };
  const ATTN = { attention: ["bg-warning", "needs you"], failed: ["bg-error", "failed"], unread: ["bg-success", "done"], working: ["bg-info", "working"] };
  const worstKind = (kinds) => kinds.some((k) => /^(input|approval|request|limited)$/.test(k)) ? "attention" : kinds.includes("failed") ? "failed" : kinds.includes("done") ? "unread" : kinds.includes("working") ? "working" : null;
  const PROGRESS_WORDS = [["attention", "needs you"], ["failed", "failed"], ["working", "working"], ["done", "done"]];
  const progressBucket = (kind) => /^(input|approval|request|limited)$/.test(kind || "") ? "attention" : /^(failed|working|done)$/.test(kind || "") ? kind : null;
  function progressOf(kinds) {
    const tally = new Map();
    for (const kind of kinds) { const bucket = progressBucket(kind); if (bucket) tally.set(bucket, (tally.get(bucket) || 0) + 1); }
    const parts = PROGRESS_WORDS.filter(([bucket]) => tally.get(bucket)).map(([bucket, word]) => `${tally.get(bucket)} ${word}`);
    return parts.length ? { text: parts.join(" · "), said: parts.join(", ") } : null;
  }
  const progressSpans = new Set(), progressButtons = new Set(), projectRefs = new Map();
  const PROGRESS_MIN_WIDTH = 215;
  function folderProgress() {
    const entries = queueEntries(), spansNow = new Set(), buttonsNow = new Set(), writes = [];
    if (entries.length) {
      for (const button of document.querySelectorAll('button[data-sidebar-row^="folder:"]:not([data-sidebar-row$=":more"])')) {
        if (button.getAttribute("aria-expanded") !== "false") continue;
        const holder = button.closest("li");
        if (holder && holder.hasAttribute("data-t3f-hp")) continue;
        const key = button.getAttribute("data-sidebar-row");
        let ref = projectRefs.get(key);
        if (!ref) {
          const full = projRefOf(button), bare = full ? null : projIdOf(button);
          ref = full || (bare ? { id: bare, env: null } : null);
          if (!ref) continue;
          projectRefs.set(key, ref);
        }
        const seen = new Set(), kinds = [], under = S.nestedIds(key);
        for (const entry of entries) {
          if ((entry.projectId !== ref.id && !under.includes(entry.projectId)) || (ref.env && entry.env && entry.env !== ref.env)) continue;
          if (S.homeIds.has(entry.id) || S.runs.has(entry.id)) continue;
          const entryKey = `${entry.env || ""}:${entry.id}`;
          if (seen.has(entryKey) || S.idleForks.has(entryKey)) continue;
          seen.add(entryKey); kinds.push(entry.kind);
        }
        const progress = progressOf(kinds);
        if (!progress) continue;
        writes.push({ button, progress, roomy: button.clientWidth >= PROGRESS_MIN_WIDTH, count: button.querySelector("span.tabular-nums") });
      }
    }
    for (const { button, progress, roomy, count } of writes) {
      setAttr(button, "aria-description", progress.said); buttonsNow.add(button); progressButtons.add(button);
      if (count && roomy) { setAttr(count, "data-t3f-prog", progress.text); spansNow.add(count); progressSpans.add(count); }
    }
    for (const span of progressSpans) if (!spansNow.has(span)) { span.removeAttribute("data-t3f-prog"); progressSpans.delete(span); }
    for (const button of progressButtons) if (!buttonsNow.has(button)) { button.removeAttribute("aria-description"); progressButtons.delete(button); }
  }
  function familyMark(kinds, holdsOpen, what) {
    const agg = worstKind(kinds);
    if (!agg && !holdsOpen) return null;
    return { agg, holdsOpen, text: `${what}: ${[agg && ATTN[agg][1], holdsOpen && "holds the open chat"].filter(Boolean).join(", ")}` };
  }
  function markEl(mark) {
    const box = document.createElement("span");
    box.className = "t3f-att";
    if (mark.agg) { const dot = document.createElement("span"); dot.className = `size-1.5 shrink-0 rounded-full ${ATTN[mark.agg][0]}`; box.append(dot); }
    if (mark.holdsOpen) { const ring = document.createElement("span"); ring.className = "t3f-ring"; box.append(ring); }
    const said = document.createElement("span"); said.className = "sr-only"; said.textContent = `, ${mark.text}`; box.append(said);
    return box;
  }
  const SIDEBAR_KINDS = /^(input|approval|request|limited|failed|done|working)$/;
  const needsReply = kind => kind === "approval" || kind === "input" || kind === "request";
  function collectQueue() {
    const next = new Map();
    if (Array.isArray(S.queueSnapshot)) {
      const now = Date.now();
      const own = sidebarOwn();
      for (const info of S.queueSnapshot) {
        const key = info.env + ":" + info.id;
        const record = own.byKey?.get(key) || own.map?.get(key);
        if (record?.archivedAt || record?.deletedAt || record?.settledOverride === "settled") continue;
        const liveKind = recordKind(record);
        const pending = info.requested === "user_input" ? "input" : info.requested ? "approval" : info.helperAsks && !record ? "request" : null;
        const request = needsReply(liveKind) ? liveKind : pending;
        const completed = timestamp(info.completed);
        const visited = Math.max(timestamp(info.visited), timestamp(record?.lastVisitedAt));
        if (timestamp(info.snooze) > now && !(record && wokeEarly(record)) &&
            !(request && timestamp(info.asked) > timestamp(info.snoozedAt))) continue;
        let kind = request || liveKind;
        if (!kind && /^(preparing|queued|starting|running|waiting)$/.test(info.status)) kind = "working";
        if (!kind && info.status === "failed") kind = "failed";
        if (!kind && info.status === "completed" && info.answered && completed > visited) kind = "done";
        if (!kind) continue;
        const at = request ? info.asked || record?.pendingUserInputAt || info.started : info.completed || info.started;
        next.set(info.id, { id: info.id, env: info.env, projectId: info.projectId, scratch: !!info.scratch, title: info.title || "Untitled chat", kind, at });
      }
    }
    S.queueById = next;
  }
  function queueEntries() {
    return Array.from(S.queueById.values());
  }
  const queuedOn = (id, env) => { const entry = S.queueById.get(id); return entry && (!env || !entry.env || entry.env === env) ? entry : null; };
  function sidebarKind(id, env) {
    if (S.stopped || typeof id !== "string" || !id) return null;
    const on = env || S.hereEnv, li = document.querySelector(`li[data-thread-item="${CSS.escape(on + ":" + id)}"]`);
    const kind = li ? nativeKind(li) : recordKind(recordOf(on, id));
    return kind && SIDEBAR_KINDS.test(kind) ? kind : queuedOn(id, on)?.kind || null;
  }
  const chatWaits = (id, env) => needsReply(queuedOn(id, env)?.kind);
  function statusHtml(h, st, kind) {
    const th = recordOf(h.env, h.id);
    if (kind === "pending") return '<span class="text-xs">Pending</span>';
    if (kind && KIND[kind]) {
      let [label, cls] = KIND[kind];
      if (kind === "working" && th) label = th.runtime && th.runtime.status === "preparing" ? "Setting up" : th.goal && th.goal.status === "active" ? "Goal" : "Working";
      if (kind === "connection" && th && /^(connecting|reconnecting)$/.test(th.connectionPhase || "")) label = th.connectionPhase === "connecting" ? "Connecting" : "Reconnecting";
      const svg0 = st && st.querySelector("svg"), svgSrc = svg0 ? svg0.outerHTML : st ? "" : iconFor(kind);
      let svg = svgSrc ? svgSrc.replace(/\sclass="([^"]*)"/, (m0, c) => ` class="${c.replace(/\bsize-[\d.]+\b/g, "").replace(/\s+/g, " ").trim()} size-3"`) : "";
      if (!svg && kind === "working") svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-dashed shrink-0 size-3" aria-hidden="true"><path d="M10.1 2.182a10 10 0 0 1 3.8 0"></path><path d="M13.9 21.818a10 10 0 0 1-3.8 0"></path><path d="M17.609 3.721a10 10 0 0 1 2.69 2.7"></path><path d="M2.182 13.9a10 10 0 0 1 0-3.8"></path><path d="M20.279 17.609a10 10 0 0 1-2.7 2.69"></path><path d="M21.818 10.1a10 10 0 0 1 0 3.8"></path><path d="M3.721 6.391a10 10 0 0 1 2.7-2.69"></path><path d="M6.391 20.279a10 10 0 0 1-2.69-2.7"></path></svg>';
      if (kind === "woke") return `<button type="button" aria-label="Dismiss Woke notification" class="t3f-woke inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${cls}">${svg}<span role="status">${esc(label)}</span></button>`;
      return `<span class="inline-flex items-center gap-1 text-xs font-medium ${cls}">${svg}${esc(label)}</span>`;
    }
    const when = th ? rowTime(th) : h.at;
    const txt = t3Ago(when);
    return txt ? `<span class="text-xs">${txt}</span>` : "";
  }
  const clearProgress = () => { for (const span of progressSpans) span.removeAttribute("data-t3f-prog"); for (const button of progressButtons) button.removeAttribute("aria-description"); progressSpans.clear(); progressButtons.clear(); projectRefs.clear(); };

  return { clearProgress, t3Ago, rowTime, kindFor, nativeKind, ATTN, worstKind, progressOf, folderProgress,
    familyMark, markEl, needsReply, collectQueue, queueEntries, sidebarKind, chatWaits, statusHtml };
});
