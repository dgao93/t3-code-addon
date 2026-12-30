
part("frame/drag", (use) => ({ api, k, listen, send, sidebarRight }) => {
  const { holdEscape } = use("kernel");
  let target = null, press = null, active = false, swallowClick = false, armed = false;

  const sdrag = (on) => {
    const de = document.documentElement;
    if (on) { de.classList.add("t3s-sdrag"); de.setAttribute("data-keybinding-capture", ""); return; }
    if (!de.classList.contains("t3s-sdrag")) return;
    de.classList.remove("t3s-sdrag");
    if (!window.__t3EscHolds && !de.classList.contains("t3d-dragging")) de.removeAttribute("data-keybinding-capture");
  };
  const finish = (e, cancel) => {
    if (!press) return;
    const wasActive = active, key = press.key;
    press = null; active = false;
    sdrag(false);
    api.hideTarget();
    if (!wasActive) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 300);
    send({ t: cancel ? "drag-end" : "drop", key, x: e ? e.clientX : 0, from: "main" });
  };

  api.showTarget = (t) => {
    if (!target) {
      target = document.createElement("div");
      target.id = "t3s-target";
      target.appendChild(document.createElement("span"));
      document.documentElement.appendChild(target);
    }
    target.style.left = `${t.x + 6}px`;
    target.style.width = `${Math.max(40, t.w - 12)}px`;
    target.classList.toggle("bad", !!t.bad);
    target.firstChild.textContent = t.label;
  };
  api.hideTarget = () => { if (target) { target.remove(); target = null; } };
  k.keep(api.hideTarget);
  api.reset = () => { press = null; active = false; armed = false; sdrag(false); api.hideTarget(); window.dispatchEvent(new CustomEvent("t3split-reset")); };
  api.arm = (v) => { armed = v; };

  listen(window, "pointermove", (e) => { if (armed && api.role === "pane") send({ t: "drag-move", x: e.clientX, from: "pane" }); }, true);
  listen(window, "pointerup", (e) => { if (armed && api.role === "pane") { armed = false; send({ t: "drop", x: e.clientX, from: "pane" }); } }, true);

  function pulls() {
    listen(document, "pointerdown", (e) => {
      if (api.role !== "main" || e.button !== 0 || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const t = e.target;
      if (!t?.closest || t.closest("button:not([data-sidebar-row]), input, textarea, a:not([data-sidebar-row]), .cv, .t3f-act, .t3f-woke, [data-slot='menu-trigger'], [data-sidebar-action-for]")) return;
      const row = t.closest(".t3f-hr[data-key], .t3s-member[data-key], li[data-thread-item]");
      if (!row) return;
      press = { key: row.dataset.key || row.dataset.threadItem };
      if (row.hasAttribute("data-d") || row.hasAttribute("data-t3f-d")) {
        try { t.setPointerCapture(e.pointerId); } catch {}
        if (row.hasAttribute("data-thread-item")) e.stopPropagation();
      }
    }, true);
    listen(window, "pointermove", (e) => {
      if (!press || api.role !== "main") return;
      if (!active) {
        if (e.clientX < sidebarRight() + 16) return;
        active = true;
        sdrag(true);
        send({ t: "drag-start", key: press.key });
      }
      if (e.buttons === 0) { finish(e, true); return; }
      send({ t: "drag-move", x: e.clientX, from: "main" });
    }, true);
    listen(window, "pointerup", (e) => finish(e, false), true);
    k.keep(() => sdrag(false));
    listen(window, "pointercancel", () => finish(null, true), true);
    listen(window, "blur", () => finish(null, true));
    listen(document, "click", (e) => { if (swallowClick) { e.preventDefault(); e.stopPropagation(); swallowClick = false; } }, true);
    listen(window, "keydown", (e) => {
      if (e.key !== "Escape" || !active || !e.isTrusted) return;
      if (document.documentElement.classList.contains("t3d-dragging")) return;
      e.preventDefault(); e.stopImmediatePropagation();
      finish(null, true);
      holdEscape();
    }, true);
    listen(window, "t3split-drag-cancel", () => finish(null, true));
  }
  return { pulls };
});
