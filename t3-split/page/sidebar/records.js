
part("sidebar/records", (use) => (S) => {
  const t3 = use("t3");
  const { rowOf, shelved } = S;

  const gidOf = (r) => (r && r.group && r.group.id) || null;
  const parentOf = (r) => (r.forkedFrom && r.forkedFrom.threadId) || (r.lineage && r.lineage.parentThreadId) || null;
  const ACTS = {
    snooze: { label: "Snooze thread", sel: 'button[data-slot="menu-trigger"] > svg.lucide-clock', tip: "top", fn: null },
    settle: { label: "Settle thread", sel: "button > svg.lucide-check", tip: "top", fn: "onSettle" },
    unsettle: { label: "Un-settle thread", sel: null, tip: "right", fn: "onUnsettle" },
    wake: { label: "Wake thread now", sel: null, tip: null, fn: "onUnsnooze" },
  };
  const realAct = (root, kind) => {
    if (!root) return null;
    const a = ACTS[kind], b = root.querySelector(`button[aria-label="${a.label}"]:not(.t3f-act)`);
    if (b) return b;
    const s = a.sel && root.querySelector(a.sel);
    return s && !s.parentElement.classList.contains("t3f-act") ? s.parentElement : null;
  };
  function withRow(li, fn) {
    const back = [];
    for (let el = li; el && el !== document.body; el = el.parentElement) if (el.hasAttribute("inert")) { back.push(el); el.removeAttribute("inert"); }
    try { return fn(); } finally { for (const el of back) if (el.isConnected) el.setAttribute("inert", ""); }
  }
  function rowFns() {
    for (const li of document.querySelectorAll("li[data-thread-item]")) {
      const el = rowOf(li), props = el && t3.above(el, ({ memoizedProps: p }) => p && typeof p === "object" && typeof p.onSettle === "function" && "thread" in p ? p : undefined, 30);
      if (props) return props;
    }
    return null;
  }
  const pressOn = (b, mouse) => {
    if (!mouse) { b.click(); return; }
    const o = { bubbles: true, cancelable: true, composed: true, button: 0, detail: 1, view: window };
    b.dispatchEvent(new PointerEvent("pointerdown", { ...o, buttons: 1, pointerType: "mouse", isPrimary: true }));
    b.dispatchEvent(new MouseEvent("mousedown", { ...o, buttons: 1 }));
    b.dispatchEvent(new PointerEvent("pointerup", { ...o, buttons: 0, pointerType: "mouse", isPrimary: true }));
    b.dispatchEvent(new MouseEvent("mouseup", { ...o, buttons: 0 }));
    b.dispatchEvent(new MouseEvent("click", { ...o, buttons: 0 }));
  };
  const ARCHIVE_COMMAND = "environment-data:commands:thread:archive";
  let ownCache = null;
  function sidebarOwn(needsArchive = false) {
    if (!needsArchive && ownCache && Date.now() - S.ownAt < 3000) return ownCache;
    const out = {}, src = Function.prototype.toString;
    t3.everywhere(t3.sidebar(), (x) => {
      const lists = t3.cells(x);
      if (needsArchive && !out.archiveCommand) for (const arr of lists) {
        if (arr.length === 6 && arr[1] === ARCHIVE_COMMAND && arr[0]?.label === ARCHIVE_COMMAND &&
            typeof arr[0].run === "function" && typeof arr[5] === "function") { out.archiveCommand = arr[5]; break; }
      }
      for (const arr of lists) for (const v of arr) {
        if (typeof v === "function") {
          if (v.length !== 1 && v.length !== 2) continue;
          const s = src.call(v); if (s.length > 6000) continue;
          if (!out.settle && s.includes("action:`settle`") && s.includes("Failed to settle")) out.settle = v;
          else if (!out.unsettle && s.includes("Failed to un-settle thread") && !s.includes("Failed to wake")) out.unsettle = v;
          else if (!out.wake && s.includes("Failed to wake thread") && !s.includes("un-settle")) out.wake = v;
          else if (!out.setGroup && v.length === 1 && s.includes("expectedGroup") && s.includes("Some threads could not be updated")) out.setGroup = v;
        } else if (v && typeof v === "object" && typeof v.unarchiveThread === "function" &&
            typeof v.archiveThread === "function" && typeof v.settleThread === "function" &&
            typeof v.unsettleThread === "function" && typeof v.reorderActiveThread === "function") {
          out.archiveActions = v;
        } else if (!out.map && v instanceof Map && v.size) {
          const a = v.values().next().value;
          if (a && typeof a === "object" && "snoozedUntil" in a && "hasPendingApprovals" in a && "settledOverride" in a) out.map = v;
        } else if (Array.isArray(v) && v.length && (!out.all || v.length > out.all.length)) {
          const a = v[0];
          if (a && typeof a === "object" && "settledOverride" in a && "snoozedUntil" in a && "hasPendingApprovals" in a && "environmentId" in a) out.all = v;
        }
      }
      if ((!needsArchive || (out.archiveActions && out.archiveCommand)) && out.settle && out.unsettle && out.wake && out.map && out.setGroup && out.all && out.all.length >= out.map.size) return true;
    });
    if (out.all) { out.byKey = new Map(); for (const t of out.all) if (t && t.id) out.byKey.set(`${t.environmentId}:${t.id}`, t); }
    ownCache = out; S.ownAt = Date.now();
    return out;
  }
  const recordOfKey = (key) => { const at = String(key || "").indexOf(":"); return at > 0 ? recordOf(key.slice(0, at), key.slice(at + 1)) : null; };
  const recordOf = (env, id) => { if (!env || !id) return null; const o = sidebarOwn(), k = `${env}:${id}`; return (o.byKey && o.byKey.get(k)) || (o.map && o.map.get(k)) || null; };
  const acting = new Map();
  function isShelved(h, rows) {
    const a = acting.get(h.id);
    if (a) return a.shelf;
    const li = rows.get(h.id);
    if (li) return shelved(li);
    const th = recordOf(h.env, h.id), now = Date.now();
    if (th) return snoozedNow(th, now) || th.settledOverride === "settled";
    return h.settled || Date.parse(h.snoozedUntil || "") > now;
  }
  const fnFor = (kind) => { const p = rowFns(), name = ACTS[kind].fn; return (p && name && p[name]) || sidebarOwn()[kind] || null; };
  const failedAt = (e) => {
    const t = e.runtime ?? e.session ?? null;
    if (!t || (t.status !== "error" && t.status !== "failed")) return undefined;
    const n = e.latestRun ?? e.latestTurn ?? null;
    return n && n.status === "failed" ? (n.completedAt ?? null) : (t.updatedAt ?? null);
  };
  const wokeEarly = (e) => {
    const t = e.source && e.source.pendingRuntimeRequest;
    if (e.hasPendingApprovals || (t != null && t.kind !== "user_input")) return true;
    const n = e.pendingUserInputAt ?? (t && t.kind === "user_input" ? t.createdAt : null);
    if (((e.hasPendingUserInput || (t && t.kind === "user_input")) && (e.snoozedAt == null || n == null || !(Date.parse(n) <= Date.parse(e.snoozedAt))))
      || e.pendingSubagentRequest != null || (e.pendingGuestMessageCount ?? 0) > 0) return true;
    const r = failedAt(e);
    return r !== undefined && (e.snoozedAt == null || (r != null && Date.parse(r) > Date.parse(e.snoozedAt)));
  };
  const snoozedNow = (e, now) => { if (e.snoozedUntil == null) return false; const n = Date.parse(e.snoozedUntil); return !(Number.isNaN(n) || n <= now) && !wokeEarly(e); };

  return { gidOf, parentOf, ACTS, realAct, withRow, rowFns, pressOn, sidebarOwn, recordOfKey, recordOf, acting,
    isShelved, fnFor, failedAt, wokeEarly, snoozedNow };
});
