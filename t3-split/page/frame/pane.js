
part("frame/pane", (use) => ({ api, k, role, listen, send }) => {
  if (role === "pane") {
    const close = document.createElement("button");
    close.id = "t3s-close";
    close.title = "Close this pane";
    close.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    close.addEventListener("click", () => send({ t: "close-pane" }));
    const pop = document.createElement("button");
    pop.id = "t3s-pop";
    pop.title = "Pop out into new window";
    pop.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
    pop.addEventListener("click", () => send({ t: "pop-out" }));
    const dock = document.createElement("button");
    dock.id = "t3s-dock";
    dock.title = "Pop back into split screen";
    dock.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M16 8l-7 7"/><path d="M9 10v5h5"/></svg>';
    dock.addEventListener("click", () => send({ t: "pop-in" }));
    k.add(document.documentElement, pop);
    k.add(document.documentElement, dock);
    const dimmer = document.createElement("div");
    dimmer.id = "t3s-dimmer";
    k.add(document.documentElement, dimmer);
    const sb = document.createElement("button");
    sb.id = "t3s-sidebar";
    sb.title = "Show sidebar (Ctrl+B)";
    sb.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></svg>';
    sb.addEventListener("click", () => send({ t: "toggle-sidebar" }));
    k.add(document.documentElement, sb);
    const bar = document.createElement("div");
    bar.id = "t3s-bar";
    let held = false;
    bar.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; bar.setPointerCapture(e.pointerId); bar.classList.add("on"); e.preventDefault(); held = true; send({ t: "divider-down", x: e.clientX, y: e.clientY }); });
    bar.addEventListener("pointermove", (e) => { if (bar.hasPointerCapture(e.pointerId)) send({ t: "divider", screenX: e.screenX, x: e.clientX }); });
    const end = (e) => {
      if (e && e.pointerId != null && bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
      bar.classList.remove("on");
      if (held) { held = false; send({ t: "divider-up" }); }
    };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
    bar.addEventListener("lostpointercapture", end);
    listen(window, "blur", () => end(null));
    k.add(document.documentElement, close);
    k.add(document.documentElement, bar);
    const PD_SKIP = 'button,a,input,textarea,select,label,img,[role="button"],[role="menuitem"],[role="menu"],[role="dialog"],[role="tab"],[role="switch"],[role="combobox"],[aria-haspopup],[draggable="true"],[contenteditable="true"],[contenteditable=""],#t3s-close,#t3s-sidebar,#t3s-bar,#t3s-pop,#t3s-dock';
    const grabbable = (el) => {
      if (!el || !el.closest || el.closest('[role="dialog"]')) return false;
      if (document.documentElement.classList.contains("t3s-popout")) return false;
      const hdr = el.closest("header");
      if (!hdr || hdr.getBoundingClientRect().top >= 8) return false;
      const hit = el.closest(PD_SKIP);
      return !(hit && hdr.contains(hit));
    };
    api.paneGrabbable = (x, y) => grabbable(document.elementFromPoint(x, y));
    let pd = null, pdSwallow = false;
    const pdClear = () => {
      if (!pd) return false;
      const was = pd.on, id = pd.id;
      pd = null;
      document.documentElement.classList.remove("t3s-pdrag");
      if (!was) return false;
      try { if (document.documentElement.hasPointerCapture(id)) document.documentElement.releasePointerCapture(id); } catch {}
      pdSwallow = true;
      setTimeout(() => { pdSwallow = false; }, 300);
      return true;
    };
    api.paneDragReset = () => { pdClear(); };
    const pdStop = (cancel, e, missed) => {
      const held = pd ? Math.round(performance.now() - pd.t) : 0, last = pd && pd.last;
      if (pdClear()) send(cancel ? { t: "pane-drag", p: "cancel", why: cancel } : { t: "pane-drag", p: "end", sx: missed ? last : e.screenX, missed: !!missed });
      else if (!cancel && e) send({ t: "pane-drag", p: "press", held });
    };
    listen(window, "pointerdown", (e) => {
      if (pd && !pd.on) pd = null;
      if (e.button !== 0 || !e.isPrimary || pd || !grabbable(e.target)) return;
      pd = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.screenX, t: performance.now(), on: false };
    }, true);
    listen(window, "pointermove", (e) => {
      if (!pd || e.pointerId !== pd.id) return;
      if (e.buttons === 0) { pdStop(false, null, true); return; }
      pd.last = e.screenX;
      if (!pd.on) {
        if (Math.hypot(e.clientX - pd.x, e.clientY - pd.y) < 6) return;
        pd.on = true;
        try { document.documentElement.setPointerCapture(pd.id); } catch {}
        try { getSelection().removeAllRanges(); } catch {}
        document.documentElement.classList.add("t3s-pdrag");
        send({ t: "pane-drag", p: "start", sx0: pd.sx, sx: e.screenX, held: Math.round(performance.now() - pd.t) });
      } else send({ t: "pane-drag", p: "move", sx: e.screenX });
      e.preventDefault();
    }, true);
    listen(window, "pointerup", (e) => { if (pd && e.pointerId === pd.id) pdStop(false, e); }, true);
    listen(window, "dragstart", (e) => { if (pd) e.preventDefault(); }, true);
    listen(window, "pointercancel", (e) => { if (pd && e.pointerId === pd.id) pdStop("cancelled by Windows"); }, true);
    listen(document.documentElement, "lostpointercapture", (e) => {
      if (!pd || !pd.on || e.pointerId !== pd.id) return;
      if (e.buttons === 0) { pdStop(false, null, true); return; }
      pd.again = (pd.again || 0) + 1;
      try { if (pd.again > 3) throw 0; document.documentElement.setPointerCapture(pd.id); } catch { pdStop("pointer lost"); }
    });
    listen(window, "blur", () => setTimeout(() => { if (pd && pd.on && !document.hasFocus()) send({ t: "pane-drag", p: "blur" }); }, 150));
    listen(window, "click", (e) => { if (pdSwallow) { pdSwallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    k.keep(() => pdClear());
    const alignClose = () => {
      const btn = Array.from(document.querySelectorAll('[class*="right-[var(--workspace-controls-right)]"] button')).find((b) => b.getBoundingClientRect().width > 0);
      if (!btn) return;
      const b = btn.getBoundingClientRect();
      const top = `${b.top}px`, size = `${b.height}px`;
      for (const el of [close, sb, pop, dock]) {
        if (el.style.top !== top) el.style.top = top;
        if (el.style.height !== size) { el.style.height = size; el.style.width = size; }
      }
      const popRight = `${Math.round(8 + b.height + 4)}px`;
      if (pop.style.right !== popRight) pop.style.right = popRight;
    };
    alignClose();
    k.every(alignClose, 500);
    listen(window, "resize", alignClose);
  }
});
