
part("frame/touched", (use) => ({ api, role, listen, send }) => {
  function passiveStartupPress(e) {
    if (role !== "main" || e.button !== 0 || !e.target?.closest) return false;
    return !e.target.closest('a,button,input,textarea,select,label,form,[role="button"],[role="link"],[role="option"],[role="menuitem"],[role="treeitem"],[role="dialog"],[contenteditable],[data-sidebar-row],[data-thread-item],[data-chat-composer-form],[data-sidebar="content"],[data-slot="sidebar-content"],[draggable="true"]');
  }
  listen(window, "pointerdown", (e) => {
    if (!e.isTrusted) return;
    const passive = passiveStartupPress(e);
    if (!passive) api.restoreTouched = true;
    send({ t: "user-input", at:Date.now(), passive, side: !!e.target?.closest?.(role === "main" ? '[data-slot="sidebar-container"]' : "#t3s-close,#t3s-pop,#t3s-dock,#t3s-bar,#t3s-sidebar") || undefined });
  }, true);
  for (const name of ["keydown","beforeinput","paste","drop","compositionstart","input","change"]) {
    listen(window, name, e => {
      if (!e.isTrusted || api.restoreTouched) return;
      if (name === "change" && e.target?.type !== "file") return;
      if (role === "main" && name === "keydown" &&
          (/^(Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ScrollLock)$/.test(e.key) || (e.altKey && e.key === "Tab"))) return;
      api.restoreTouched = true;
      if (role === "pane") send({ t: "restore-touched" });
      if (role === "main" && name !== "keydown") send({ t: "restore-edit" });
    }, true);
  }
  if (role === "pane") for (const name of ["pointerdown","keydown","beforeinput","paste","drop","compositionstart","input"]) {
    listen(window, name, e => {
      if (!e.isTrusted || !location.hash.startsWith("#/draft/")) return;
      api.draftTouchedAt = Date.now();
      api.draftVisitTouched = true;
      if (name !== "pointerdown" && name !== "keydown" &&
          (api.editNotified !== location.hash || api.draftTouchedAt - api.editNotifiedAt > 500)) {
        api.editNotified = location.hash;
        api.editNotifiedAt = api.draftTouchedAt;
        send({t:"draft-edited",at:api.draftTouchedAt});
      }
    }, true);
  }

  if (role === "pane") {
    const resetDraftVisit = () => {
      if (location.hash.startsWith("#/draft/")) return;
      api.draftVisitTouched = false;
      api.editNotified = null;
    };
    if (window.navigation) listen(window.navigation,"currententrychange",resetDraftVisit);
    listen(window,"hashchange",resetDraftVisit);
    listen(window,"popstate",resetDraftVisit);
  }

  const terminalFocus = () => { const at = document.activeElement; send({t:"terminal-focus", active:!!at?.closest?.(".xterm, .xterm-helper-textarea, [data-terminal-owner]"),
    field: (role === "main" && !!at?.closest?.('[data-slot="sidebar-container"]') && at.matches('input,textarea,[contenteditable="true"]')) || undefined}); };
  listen(document, "focusin", terminalFocus, true);
  listen(document, "focusout", () => queueMicrotask(terminalFocus), true);
  terminalFocus();
});
