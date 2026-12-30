
part("sidebar/tips", (use) => (S) => {
  const { setStyle, setAttr, folderList, inSidebar, ACTS, later, nextFrame } = S;

  const TIP_POP = "relative flex origin-(--transform-origin) rounded-md text-popover-foreground text-xs transition-[scale,opacity] before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 data-instant:duration-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)] border bg-popover not-dark:bg-clip-padding shadow-md/5 max-w-80 wrap-anywhere whitespace-normal leading-snug";
  let tipTimer = 0, tipClosedAt = 0;
  function hideTip(instant) {
    clearTimeout(tipTimer); tipTimer = 0;
    if (!S.tip) return;
    const t = S.tip; S.tip = null; tipClosedAt = Date.now();
    if (instant) { t.el.remove(); return; }
    t.pop.removeAttribute("data-open"); t.pop.setAttribute("data-closed", ""); t.pop.setAttribute("data-ending-style", "");
    later(() => t.el.remove(), 150);
  }
  function showTip(btn, text, side) {
    hideTip(true);
    const instant = Date.now() - tipClosedAt < 400;
    const open = () => {
      tipTimer = 0;
      if (S.stopped || !btn.isConnected) return;
      const el = document.createElement("div");
      el.className = "pointer-events-none z-[140] max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none";
      el.setAttribute("data-slot", "tooltip-positioner"); el.setAttribute("role", "presentation"); el.setAttribute("data-t3f-tip", "");
      el.style.cssText = "position:fixed;left:0;top:0";
      const pop = document.createElement("div");
      pop.className = TIP_POP; pop.setAttribute("data-slot", "tooltip-popup"); pop.setAttribute("data-open", ""); pop.setAttribute("role", "tooltip");
      if (instant) { el.setAttribute("data-instant", ""); pop.setAttribute("data-instant", ""); }
      const vp = document.createElement("div"); vp.className = "min-w-0 px-2 py-1"; vp.setAttribute("data-slot", "tooltip-viewport"); vp.textContent = text;
      pop.append(vp); el.append(pop); document.body.append(el);
      const b = btn.getBoundingClientRect(), w = el.offsetWidth, ht = el.offsetHeight, W0 = window.innerWidth, H0 = window.innerHeight, pad = 5;
      const edge = paneEdge(), R0 = edge != null ? edge : W0;
      let s = side, x, y;
      if (s === "right" && edge != null && b.right + 4 + w > edge - pad) s = "top";
      if (s === "right") { x = b.right + 4; if (x + w > W0 - pad && b.left - 4 - w >= pad) { s = "left"; x = b.left - 4 - w; } y = b.top + b.height / 2 - ht / 2; }
      else { y = b.top - 4 - ht; if (y < pad) { s = "bottom"; y = b.bottom + 4; } x = b.left + b.width / 2 - w / 2; }
      x = Math.max(pad, Math.min(x, R0 - pad - w)); y = Math.max(pad, Math.min(y, H0 - pad - ht));
      el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
      if (text === ACTS.settle.label) {
        s = "top";
        trackSettleTip(el, btn);
      }
      pop.setAttribute("data-side", s);
      pop.style.setProperty("--transform-origin", s === "right" ? "0 50%" : s === "left" ? "100% 50%" : s === "bottom" ? "50% 0" : "50% 100%");
      if (!instant) { pop.setAttribute("data-starting-style", ""); nextFrame(() => nextFrame(() => pop.removeAttribute("data-starting-style"))); }
      S.tip = { el, pop, btn };
    };
    if (instant) open(); else tipTimer = setTimeout(open, 600);
  }
  const tipOff = () => hideTip(true);
  function paneEdge() {
    if (!document.documentElement.classList.contains("t3s-panes-shown")) return null;
    const sb = document.querySelector('[data-slot="sidebar-inner"]') || document.querySelector('[data-sidebar="sidebar"]') || (folderList() || {}).parentElement;
    const r = sb && sb.getBoundingClientRect();
    return r && r.width ? r.right : null;
  }
  const threadRow = 'li[data-thread-item] [data-sidebar-row]';
  const tipHost = '[data-slot="tooltip-positioner"]';
  function quietChatCard(pos) {
    const pop = pos.querySelector('[data-slot="tooltip-popup"]');
    if (!pop) return false;
    const card = pop.querySelector('[data-slot="tooltip-viewport"] .max-w-80.flex-col > .truncate.leading-tight + .grid.text-muted-foreground');
    const mark = "data-t3f-chat-card";
    if (!card) { pop.removeAttribute(mark); return false; }
    const owner = pop.id && document.querySelector('[aria-describedby~="' + CSS.escape(pop.id) + '"]');
    const row = owner || document.querySelector(threadRow + ":hover") || document.activeElement;
    if (row?.matches(threadRow) && (inSidebar(row) || row.closest('[data-slot="sidebar-inner"]'))) {
      setAttr(pop, mark, "");
    } else if (owner || !pop.hasAttribute("data-ending-style")) {
      pop.removeAttribute(mark);
    }
    return pop.hasAttribute(mark);
  }
  const settleTips = new Map();
  let settleFrame = 0;
  function releaseSettleTip(pos) {
    if (!settleTips.delete(pos)) return;
    pos.removeAttribute("data-t3f-settle-tip");
    for (const key of ["--t3f-center", "--t3f-above", "--t3f-limit"]) pos.style.removeProperty(key);
    if (!settleTips.size && settleFrame) { cancelAnimationFrame(settleFrame); settleFrame = 0; }
  }
  function placeSettleTip(pos, btn) {
    const rect = btn.getBoundingClientRect();
    const sb = btn.closest('[data-slot="sidebar-inner"],[data-sidebar="sidebar"]') || folderList()?.parentElement;
    const edge = sb?.getBoundingClientRect().right || window.innerWidth;
    const right = Math.min(edge, paneEdge() ?? edge, window.innerWidth);
    setStyle(pos, "--t3f-center", (rect.left + rect.width / 2) + "px");
    setStyle(pos, "--t3f-above", (rect.top - 4) + "px");
    setStyle(pos, "--t3f-limit", (right - 5) + "px");
    setAttr(pos, "data-t3f-settle-tip", "");
  }
  function followSettleTips() {
    settleFrame = 0;
    if (S.stopped) return;
    for (const [pos, btn] of settleTips) {
      if (!pos.isConnected || !btn.isConnected || pos.hidden || pos.hasAttribute("data-closed") ||
          pos.querySelector('[data-slot="tooltip-popup"][data-closed]')) releaseSettleTip(pos);
      else placeSettleTip(pos, btn);
    }
    if (settleTips.size) settleFrame = requestAnimationFrame(followSettleTips);
  }
  function trackSettleTip(pos, btn) {
    settleTips.set(pos, btn);
    placeSettleTip(pos, btn);
    if (!settleFrame) settleFrame = requestAnimationFrame(followSettleTips);
  }
  function syncSettleTip(pos) {
    if (pos.hasAttribute("data-t3f-tip")) return false;
    const pop = pos.querySelector('[data-slot="tooltip-popup"]');
    if (pop && !pos.hidden && !pos.hasAttribute("data-closed") && !pop.hasAttribute("data-closed") &&
        pop.textContent.trim() === ACTS.settle.label) {
      const owner = pop.id && document.querySelector('[aria-describedby~="' + CSS.escape(pop.id) + '"]');
      const hovered = document.querySelector('li[data-thread-item] button[aria-label="Settle thread"]:hover');
      for (const el of [owner, hovered, document.activeElement]) {
        const btn = el?.closest?.("button"), li = btn?.closest("li[data-thread-item]");
        if (li && (inSidebar(btn) || btn.closest('[data-slot="sidebar-inner"]')) &&
            (btn.getAttribute("aria-label") === ACTS.settle.label || btn.querySelector("svg.lucide-check"))) {
          trackSettleTip(pos, btn);
          return true;
        }
        if (el === owner && owner && !owner.matches(threadRow)) break;
      }
    }
    releaseSettleTip(pos);
    return false;
  }
  const tipFixed = new WeakSet();
  function fixT3Tip(pos) {
    if (!pos.isConnected || settleTips.has(pos) || pos.closest("[data-t3f-tip]") || pos.querySelector("[data-t3f-chat-card]")) return;
    pos.style.translate = "";
    const edge = paneEdge(); if (edge == null) return;
    let r = pos.getBoundingClientRect(); if (!r.width || r.right <= edge - 2) return;
    let a = null;
    const hov = [...document.querySelectorAll(":hover")].pop(), act = document.activeElement;
    for (const el of [hov, act]) { const b = el && el.closest && el.closest("button, [role='button'], a"); if (b && inSidebar(b)) { a = b; break; } }
    if (!a || r.left > edge + 200) return;
    const ar = a.getBoundingClientRect(), pad = 5, pop = pos.firstElementChild;
    const cap = Math.max(80, Math.floor(edge - 2 * pad));
    if (r.width > cap) { pos.style.maxWidth = `${cap}px`; if (pop) { pop.style.maxWidth = `${cap}px`; pop.style.whiteSpace = "normal"; } r = pos.getBoundingClientRect(); }
    let x = Math.max(pad, Math.min(ar.left + ar.width / 2 - r.width / 2, edge - pad - r.width)), y = ar.top - 4 - r.height, below = false;
    if (y < pad) { y = ar.bottom + 4; below = true; }
    pos.style.translate = `${Math.round(x - r.left)}px ${Math.round(y - r.top)}px`;
    if (pop) pop.style.setProperty("--transform-origin", below ? "50% 0" : "50% 100%");
    if (!tipFixed.has(pos)) { tipFixed.add(pos); tipMo.observe(pos, { attributes: true, attributeFilter: ["style"] }); }
  }
  let tipFixing = false;
  const tipMo = new MutationObserver((recs) => {
    if (S.stopped || tipFixing) return;
    const seen = new Set();
    for (const rec of recs) {
      const node = rec.target.nodeType === 1 ? rec.target : rec.target.parentElement;
      const host = node?.closest(tipHost);
      if (host) seen.add(host);
      for (const n of rec.addedNodes) if (n.nodeType === 1) {
        watchPortal(n);
        if (n.matches(tipHost)) seen.add(n);
        else if (!host && (n.hasAttribute("data-base-ui-portal") || rec.target !== document.body)) {
          for (const pos of n.querySelectorAll(tipHost)) seen.add(pos);
        }
      }
    }
    for (const pos of seen) {
      const card = quietChatCard(pos);
      if (syncSettleTip(pos) || card) seen.delete(pos);
    }
    if (!seen.size || !document.documentElement.classList.contains("t3s-panes-shown") || paneEdge() == null) return;
    nextFrame(() => { if (S.stopped) return; tipFixing = true; try { for (const p of seen) fixT3Tip(p); } finally { tipMo.takeRecords(); tipFixing = false; } });
  });
  const portals = new WeakSet();
  function watchPortal(n) { if (n && n.nodeType === 1 && n.parentElement === document.body && n.hasAttribute("data-base-ui-portal") && !portals.has(n)) { portals.add(n); tipMo.observe(n, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-closed", "data-open", "hidden"] }); } }
  function checkDescribedTip(target) {
    for (const id of (target.getAttribute("aria-describedby") || "").split(/\s+/)) {
      const pos = id && document.getElementById(id)?.closest(tipHost);
      if (pos) { quietChatCard(pos); syncSettleTip(pos); }
    }
  }
  const releaseTips = () => { for (const pos of settleTips.keys()) releaseSettleTip(pos); };

  return { releaseTips, hideTip, showTip, tipOff, tipMo, watchPortal, checkDescribedTip };
});
