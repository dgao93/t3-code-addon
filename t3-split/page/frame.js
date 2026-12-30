
part("frame", (use) => function frame(api, k, role) {
  const { send, holdEscape, notices } = use("kernel"), t3 = use("t3"), { listen } = k;
  const box = { api, k, role, listen, send, sidebarRight };

  api.t3Run = t3.run;

  use("frame/file-links")(box);

  api.holdEscape = holdEscape;
  window.__t3HoldEscape = holdEscape;

  let lastGoodSidebar = 0, sidebarLostAt = 0, sidebarMissSent = false;
  function sidebarRight() {
    const c = document.querySelector('[data-slot="sidebar-container"]');
    if (!c) {
      if (!sidebarLostAt) sidebarLostAt = Date.now();
      if (!sidebarMissSent && api.role === "main" && Date.now() - sidebarLostAt > 10000) { sidebarMissSent = true; send({ t: "sidebar-miss", kept: lastGoodSidebar }); }
      return lastGoodSidebar;
    }
    sidebarLostAt = 0;
    sidebarMissSent = false;
    const r = c.getBoundingClientRect();
    lastGoodSidebar = r.width > 0 && r.right > 0 ? Math.round(r.right) : 0;
    return lastGoodSidebar;
  }
  api.sidebarRight = sidebarRight;

  const { pulls } = use("frame/drag")(box);
  use("frame/touched")(box);
  pulls();
  use("frame/clicks")(box);
  use("frame/rename")(box);
  use("frame/reports")(box);
  use("frame/notices")(box);
  use("frame/viewer")(box);
  use("frame/pane")(box);

  api.toast = notices(k);
  if (role === "main") listen(window, "click", (e) => {
    if (!document.documentElement.classList.contains("t3s-split")) return;
    const b = e.target && e.target.closest && e.target.closest('button[data-sidebar="menu-button"][aria-label="New thread"]');
    if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    send({ t: "new-thread-btn" });
  }, true);

  const typingBox = (t) => !!(t && t.nodeType === 1 && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')));
  listen(window, "keydown", (e) => {
    if (api.role !== "pane" || !e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.isComposing) return;
    const k = String(e.key || "").toLowerCase();
    if (e.shiftKey) { if (e.code === "KeyS" || k === "s") send({ t: "shelf-watch", why: "Ctrl+Shift+S in a pane" }); return; }
    if (e.code !== "KeyZ" && k !== "z") return;
    if (e.defaultPrevented) { send({ t: "undo-settle-t3" }); return; }
    if (typingBox(e.target) || typingBox(document.activeElement)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [data-slot="menu-popup"][data-open]')) return;
    setTimeout(() => send({ t: e.defaultPrevented ? "undo-settle-t3" : "undo-settle" }), 0);
  }, true);
  listen(window, "keydown", (event) => {
    if (!event.isTrusted || event.key !== "Tab" || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.repeat || event.isComposing) return;
    const spot = event.target && event.target.nodeType === 1 ? event.target : document.activeElement;
    if (spot?.closest?.(".monaco-editor, .cm-editor, .xterm, select, input.t3-rename, #t3s-rename, [data-slot='menu-popup']")) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [data-slot="menu-popup"][data-open]')) return;
    if ([...document.querySelectorAll('[role="menu"], [role="listbox"]')].some((open) => open.getClientRects().length)) return;
    setTimeout(() => { if (window.__t3split === api && !event.defaultPrevented) send({ t: "recent-toggle" }); }, 0);
  }, true);
  listen(window, "click", (e) => {
    if (api.role === "pane" && e.target && e.target.closest && e.target.closest('[role="menuitem"], [role="menuitemradio"]')) send({ t: "shelf-watch", why: "a menu item in a pane" });
  }, true);
});
