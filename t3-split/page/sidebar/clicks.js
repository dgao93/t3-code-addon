
part("sidebar/clicks", (use) => (S) => {
  const { shut, CHEV, queue, threadOf, rowOf, isAway, inSidebar, holdEscape, chooseQueue } = S;

  const ROWLIKE = ".t3q-new, .t3w-list button, .t3q-saved button, .t3ph button, .t3f-hh, .t3f-hr, .t3f-more, .t3s-inactive, .t3s-sr:not(.t3s-archived), [data-sidebar-row]";
  const onArrow = (e) => {
    if (e.key === "Escape" && S.queueMode === "scheduled" && !S.dragging && !S.renaming && !e.defaultPrevented && !e.isComposing &&
        !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && document.activeElement?.closest?.(".t3s-sched .t3s-rows")) {
      e.preventDefault(); e.stopImmediatePropagation(); holdEscape(); chooseQueue("projects");
      S.queuePanel?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      return;
    }
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return;
    const focused = document.activeElement;
    const a = focused?.closest?.(".t3s-sr") || (focused?.matches?.(".t3f-disc") ? focused.closest(".t3f-hr") : focused);
    if (!a || !a.matches || !a.matches(ROWLIKE) || !inSidebar(a)) return;
    const all = [...document.querySelectorAll(ROWLIKE)].filter((x) => inSidebar(x) && x.getClientRects().length && !x.closest("[inert]") && !x.closest(".t3f-act"))
      .map((x) => [x, x.matches(".t3q-new") ? -Infinity : x.getBoundingClientRect().top]).sort((p, q) => p[1] - q[1]).map((p) => p[0]);
    const i = all.indexOf(a);
    let to = all[i + (e.key === "ArrowDown" ? 1 : -1)];
    if (!to && a.matches(".t3q-new") && e.key === "ArrowUp") to = S.queuePanel?.querySelector('[aria-pressed="true"]');
    e.preventDefault(); e.stopImmediatePropagation();
    if (to) { if (to.tabIndex < 0 && !to.matches("button")) to.tabIndex = -1; (to.querySelector(".t3s-open") || to).focus({ preventScroll: false }); }
  };
  const onChevron = (e) => {
    const t = e.target && e.target.closest ? e.target.closest("[data-sidebar-row]") : null;
    const li = t && t.parentElement && t.parentElement.closest("li[data-t3f-kids]");
    if (!li || rowOf(li) !== t) return null;
    const r = t.getBoundingClientRect(), x = r.right - e.clientX;
    return x >= 10 - 5 && x <= 10 + CHEV + 5 ? li : null;
  };
  const SWALLOW = ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick", "contextmenu"];
  const swallow = (e) => { if (e.button === 0 && onChevron(e)) { e.preventDefault(); e.stopPropagation(); } };
  const onClick = (e) => {
    if (e.button !== 0) return;
    const li = onChevron(e);
    if (!li) return;
    e.preventDefault(); e.stopPropagation();
    const tid = threadOf(li);
    if (shut.has(tid)) shut.delete(tid); else shut.add(tid);
    console.debug("__t3f-shut " + JSON.stringify([...shut]));
    queue();
  };
  const mergedHead = (el) => {
    const b = el && el.closest ? el.closest('button[data-sidebar-row^="group:"]') : null;
    const h = b && b.parentElement, item = h && h.getAttribute("data-t3f-mhead");
    if (!item) return null;
    const li = document.querySelector(`li[data-thread-item="${CSS.escape(item)}"]`), row = li && rowOf(li);
    return row ? { b, h, li, row } : null;
  };
  let down = null;
  const onDown = (e) => { down = e.button === 0 && mergedHead(e.target) ? { x: e.clientX, y: e.clientY } : null; };
  const onHead = (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const m = mergedHead(e.target);
    if (!m) return;
    if (e.detail === 0 && !e.isTrusted) return;
    if (e.detail !== 0) {
      const span = e.target.closest && e.target.closest("span");
      if (!span || !m.b.contains(span)) return;
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      if (m.h.parentElement && m.h.parentElement.querySelector(":scope > li.z-20")) return;
    }
    down = null;
    e.preventDefault(); e.stopPropagation();
    const was = m.li.hasAttribute("inert");
    m.li.removeAttribute("inert");
    try { m.row.click(); } finally { if (was && m.li.isConnected) m.li.setAttribute("inert", ""); }
  };
  const onKey = (e) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const a = document.activeElement;
    if (!a || !a.closest) return;
    let to = null;
    if (e.key === "ArrowDown") {
      const m = mergedHead(a);
      if (m && a === m.b) { const order = (x) => +x.style.order || 0; const sibs = [...m.h.parentElement.children].filter((x) => x !== m.li && order(x) > order(m.h) && !x.hasAttribute("data-t3f-hide") && !isAway(x)).sort((x, y) => order(x) - order(y)); to = sibs[0] && rowOf(sibs[0]); }
    } else {
      const li = a.closest("li[data-thread-item]");
      const prev = li && [...li.parentElement.children].filter((x) => (+x.style.order || 0) < (+li.style.order || 0) && !x.hasAttribute("data-t3f-hide") && !isAway(x)).sort((x, y) => (+y.style.order || 0) - (+x.style.order || 0));
      if (prev && prev[0] && prev[0].hasAttribute("data-t3f-merged") && prev[1] && prev[1].hasAttribute("data-t3f-mhead")) to = prev[1].querySelector('button[data-sidebar-row^="group:"]');
    }
    if (to && (to.closest("[inert]") || !to.getClientRects().length)) to = null;
    if (!to) return;
    e.preventDefault(); e.stopPropagation();
    to.focus();
  };

  return { ROWLIKE, onArrow, onChevron, SWALLOW, swallow, onClick, onDown, onHead, onKey };
});
