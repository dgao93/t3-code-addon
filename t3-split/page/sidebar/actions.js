
part("sidebar/actions", (use) => (S) => {
  const { queue, rowOf, pageLog, t3Rows, toast, ACTS, realAct, withRow, pressOn, recordOf, acting, fnFor, snoozedNow,
    hideTip, showTip, t3Ago, kindFor, statusHtml, watchShelving, later, nextFrame } = S;

  const SVG = (cls, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true">${inner}</svg>`;
  const ICON = { snooze: SVG("lucide lucide-clock size-3", '<path d="M12 6v6l4 2"></path><circle cx="12" cy="12" r="10"></circle>'), settle: SVG("lucide lucide-check size-3", '<path d="M20 6 9 17l-5-5"></path>'),
    unsettle: SVG("lucide lucide-undo-2 mb-px size-3.5", '<path d="M9 14 4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"></path>'),
    wake: SVG("lucide lucide-alarm-clock-off mb-px size-3", '<path d="M6.87 6.87a8 8 0 1 0 11.26 11.26"></path><path d="M19.9 14.25a8 8 0 0 0-9.15-9.15"></path><path d="m22 6-3-3"></path><path d="M6.26 18.67 4 21"></path><path d="m2 2 20 20"></path><path d="M4 4 2 6"></path>') };
  const BTN = {
    snooze: "inline-flex h-full cursor-pointer items-center gap-0.5 rounded-md bg-transparent px-1.5 text-xs text-muted-foreground hover:text-foreground",
    settle: "inline-flex cursor-pointer items-center gap-1 rounded-md bg-transparent px-2 text-xs text-muted-foreground hover:text-foreground",
    lone: "pointer-events-none absolute inset-y-0 right-0 -mr-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-transparent px-1.5 text-xs text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100 group-any-hover/sidebar-row:pointer-events-auto group-any-hover/sidebar-row:opacity-100",
  };
  function stateOf(h, rows) {
    const li = rows.get(h.id), r = li && rowOf(li), slot = r && r.querySelector("span.ml-auto");
    const kind = kindFor(h, slot && slot.firstElementChild), st = statusHtml(h, slot && slot.firstElementChild, kind);
    let acts, open = false;
    if (r) {
      acts = Object.keys(ACTS).filter((k) => realAct(r, k));
      const sn = realAct(r, "snooze"); open = !!(sn && sn.getAttribute("aria-expanded") === "true");
    } else {
      const th = recordOf(h.env, h.id), now = Date.now();
      const snoozed = th ? snoozedNow(th, now) : Date.parse(h.snoozedUntil || "") > now;
      const settled = th ? th.settledOverride === "settled" : h.settled;
      acts = [snoozed ? "wake" : settled ? "unsettle" : "settle"];
      if (!fnFor(acts[0])) acts = [];
    }
    const icons = {};
    for (const k of ["unsettle", "wake"]) if (acts.includes(k)) { const b = realAct(r, k) || realAct(document, k); if (b) icons[k] = b.innerHTML; }
    return { st, acts, open, icons, kind };
  }
  let skipId = null, skipUntil = 0;
  const skipped = (id) => { if (skipId === id && Date.now() < skipUntil) { skipId = null; return true; } return false; };
  const anchored = new Map();
  function anchorTo(real, id) {
    let last = null;
    anchored.set(real, { id, at: Date.now() });
    Object.defineProperty(real, "getBoundingClientRect", { configurable: true, value() {
      const mine = document.querySelector(`.t3f-hr[data-id="${CSS.escape(id)}"] .t3f-snz`);
      if (mine && mine.getClientRects().length) last = mine.getBoundingClientRect();
      return last || Element.prototype.getBoundingClientRect.call(this);
    } });
  }
  function unanchor(all) {
    for (const [b, a] of anchored) if (all || !b.isConnected || (Date.now() - a.at > 1500 && b.getAttribute("aria-expanded") !== "true")) { delete b.getBoundingClientRect; anchored.delete(b); }
  }
  let actSeq = 0;
  function dismissWoke(h) {
    const li = t3Rows().get(h.id), b = li && li.querySelector('button[aria-label="Dismiss Woke notification"]');
    if (b) withRow(li, () => b.click());
  }
  function expect(h, kind) {
    if (!h.env || (kind !== "settle" && kind !== "unsettle" && kind !== "wake")) return;
    const shelf = kind === "settle", op = ++actSeq;
    acting.set(h.id, { shelf, op });
    S.ownAt = 0; S.homeSig = ""; S.drawHome();
    let n = 0;
    const check = () => {
      if (S.stopped || !acting.has(h.id) || acting.get(h.id).op !== op) return;
      S.ownAt = 0;
      const th = recordOf(h.env, h.id), now = Date.now();
      const done = th && (kind === "settle" ? th.settledOverride === "settled" : kind === "unsettle" ? th.settledOverride !== "settled" : !snoozedNow(th, now));
      if (done || ++n >= 34) {
        acting.delete(h.id); S.homeSig = ""; queue();
        if (!done) { pageLog(`hover button: ${kind} on ${h.id} not confirmed by T3 in 5 s; shown as T3 has it`); toast(kind === "settle" ? "T3 did not settle the chat." : "T3 did not bring the chat back."); }
        return;
      }
      later(check, 150);
    };
    later(check, 150);
  }
  function afterSnooze(h, real) {
    let n = 0, closedAt = 0;
    const tick = () => {
      if (S.stopped || ++n > 200) return;
      if (!closedAt) { if (real.isConnected && real.getAttribute("aria-expanded") === "true") { later(tick, 150); return; } closedAt = n; }
      S.ownAt = 0; S.homeSig = ""; queue();
      if (n - closedAt < 20) later(tick, 150);
    };
    later(tick, 300);
  }
  function act(h, kind, mouse) {
    hideTip(true);
    const li = t3Rows().get(h.id), real = li && realAct(rowOf(li) || li, kind);
    if (real) {
      if (kind === "snooze") anchorTo(real, h.id);
      pageLog(`hover button: ${kind} on ${h.id}, through T3's own button`);
      withRow(li, () => kind === "snooze" ? pressOn(real, mouse) : real.click());
      if (kind === "snooze") afterSnooze(h, real); else expect(h, kind);
      if (kind === "snooze") { let n = 0; const mark = () => { if (S.stopped) return; const p = document.getElementById(real.getAttribute("aria-controls") || ""), pos = p && p.closest('[data-slot="menu-positioner"]'); if (pos) pos.setAttribute("data-t3f-anchor", ""); else if (++n < 40) nextFrame(mark); }; nextFrame(mark); }
      return;
    }
    S.ownAt = 0;
    const name = ACTS[kind].fn, fn = name ? fnFor(kind) : null;
    if (!fn || !h.env) { pageLog(`hover button: ${kind} on ${h.id}: T3's own ${name || "menu"} was not found; nothing done`); toast("Could not do that here. Use T3's own row for this chat."); return; }
    pageLog(`hover button: ${kind} on ${h.id}, through T3's own ${name} (T3 drew no row)`);
    try {
      if (kind === "settle") watchShelving("the tick", [`${h.env}:${h.id}`]);
      fn({ environmentId: h.env, threadId: h.id });
      expect(h, kind);
    } catch (error) {
      pageLog(`hover button: ${kind} failed: ${error.message || error}`);
      toast("Could not do that");
    }
  }
  function wireAct(b, h, kind) {
    const side = ACTS[kind].tip, label = ACTS[kind].label;
    if (kind === "snooze") b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const li = t3Rows().get(h.id), real = li && realAct(rowOf(li) || li, "snooze");
      if (real && real.getAttribute("aria-expanded") === "true") { skipId = h.id; skipUntil = Date.now() + 1500; }
    }, true);
    b.addEventListener("pointerenter", (e) => { if (side && e.pointerType === "mouse") showTip(b, label, side); });
    b.addEventListener("pointerleave", () => hideTip());
    b.addEventListener("pointerdown", (e) => { hideTip(true); e.stopPropagation(); });
    b.addEventListener("focus", () => { if (side && b.matches(":focus-visible")) showTip(b, label, side); });
    b.addEventListener("blur", () => hideTip());
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (kind === "snooze" && skipped(h.id)) return; act(h, kind, e.detail > 0); });
    b.addEventListener("dblclick", (e) => e.stopPropagation());
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); });
  }
  function slotFor(h, s) {
    const out = document.createElement("span");
    out.className = "relative ml-auto flex h-6 shrink-0 items-center justify-end min-w-8";
    const snz = s.acts.includes("snooze"), stl = s.acts.includes("settle"), lone = s.acts.includes("wake") ? "wake" : s.acts.includes("unsettle") ? "unsettle" : null;
    const time = document.createElement("span");
    time.className = "inline-flex justify-end tabular-nums text-secondary-label transition-opacity" + (snz || stl || lone ? " group-any-hover/sidebar-row:opacity-0" : "")
      + (snz && !lone ? " group-any-hover/sidebar-row:pointer-events-none group-any-hover/sidebar-row:absolute group-any-hover/sidebar-row:right-0" : "")
      + (s.open ? " pointer-events-none absolute right-0 opacity-0" : "");
    if (s.st != null) { const tmp = document.createElement("span"); tmp.innerHTML = s.st; for (const x of tmp.querySelectorAll("[id]")) x.removeAttribute("id"); time.append(...tmp.childNodes); }
    else { const m = document.createElement("span"); m.className = "text-xs"; m.textContent = h.busy ? "Working" : t3Ago(h.at); time.append(m); }
    out.append(time);
    const mk = (kind, cls, html) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = `${cls} t3f-act${kind === "snooze" ? " t3f-snz" : ""}`; b.setAttribute("aria-label", ACTS[kind].label);
      if (kind === "snooze") { b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", s.open ? "true" : "false"); }
      b.innerHTML = html;
      wireAct(b, h, kind);
      return b;
    };
    if (lone) out.append(mk(lone, `${BTN.lone} t3f-lone`, s.icons[lone] || ICON[lone]));
    else if (snz || stl) {
      const box = document.createElement("span");
      box.className = "t3f-acts pointer-events-none absolute inset-y-0 right-0 -mr-2 flex items-stretch self-stretch opacity-0 transition-opacity has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100 group-any-hover/sidebar-row:pointer-events-auto group-any-hover/sidebar-row:opacity-100"
        + (snz ? " group-any-hover/sidebar-row:static has-[:focus-visible]:static" : "") + (s.open ? " pointer-events-auto static opacity-100" : "");
      if (snz) box.append(mk("snooze", BTN.snooze, ICON.snooze));
      if (stl) box.append(mk("settle", BTN.settle, ICON.settle));
      out.append(box);
    }
    return out;
  }

  return { stateOf, skipped, unanchor, dismissWoke, expect, slotFor };
});
