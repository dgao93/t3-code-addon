
part("frame/clicks", (use) => ({ api, listen, send }) => {
  const t3 = use("t3");

  function noteDraftPick(e) {
    if (api.role !== "main" || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey ||
        (e.type === "click" ? e.button !== 0 : e.repeat || !["Enter"," "].includes(e.key))) return;
    const card = e.target?.closest?.('[data-testid="sidebar-draft-row"]');
    if (!card) return;
    const inner = e.target.closest("button,input,textarea,[role=menuitem]");
    if (inner && inner !== card && card.contains(inner)) return;
    const key = card.dataset.sidebarRow || "";
    if (key.startsWith("draft:")) send({t:"draft-picked",id:key.slice(6)});
  }
  listen(window, "click", noteDraftPick, true);
  listen(window, "keydown", noteDraftPick, true);
  listen(document, "click", (e) => {
    if (api.role !== "main" || e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
    const t = e.target;
    const li = t && t.closest && t.closest("li[data-thread-item]");
    if (!li) return;
    const inner = t.closest('button, a, input, textarea, select, [role="menuitem"], [contenteditable="true"]');
    if (inner && li.contains(inner) && !inner.hasAttribute("data-sidebar-row")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    send({ t: "open-beside", key: li.dataset.threadItem });
  }, true);
  listen(document, "click", (e) => {
    if (!e.isTrusted || e.button !== 0) return;
    const b = e.target && e.target.closest && e.target.closest('button[aria-label="Fork from this response"]');
    if (!b || b.disabled) return;
    let run = null;
    try {
      run = t3.above(b, ({ memoizedProps: p }) => typeof p?.projectedItem?.item?.runId === "string" && p.projectedItem.item.runId || undefined, 40) ?? null;
    } catch {}
    send({ t: "fork-click", hash: location.hash, run });
  }, true);
  const forkCtx = (e) => {
    if (!e.isTrusted) return;
    const li = e.target && e.target.closest && e.target.closest("li[data-thread-item]");
    const sr = !li && e.target && e.target.closest && e.target.closest(".t3f-hr[data-key], .t3s-sched .t3s-sr");
    send(li ? { t: "fork-ctx", key: li.dataset.threadItem } : sr ? { t: "fork-ctx", key: sr.getAttribute("data-key") || "" } : { t: "fork-ctx" });
  };
  listen(document, "contextmenu", forkCtx, true);
  listen(document, "pointerdown", (e) => { if (e.button === 0 && e.target && e.target.closest && e.target.closest("button")) forkCtx(e); }, true);
});
