
part("composer/stop", (use) => ({
  shared, keep, onScreen, formSelector, nativeStop, modeProps, pageRoute, editorMatch, closeMenu
}) => {
  const { draftStore } = use("t3");
  shared.route = pageRoute();
  let pressedStop = null;
  keep(() => clearTimeout(shared.retry));
  function ownsStop(form) {
    if (!form || form !== document.querySelector(formSelector) || !form.isConnected || shared.route !== pageRoute()) return false;
    try {
      const props = modeProps(form), ref = props?.routeThreadRef;
      if (props?.routeKind !== "server" || !ref?.environmentId || !ref.threadId) return false;
      if (editorMatch(form)) return true;
      const draft = /^#\/draft\/([^/]+)$/.exec(shared.route);
      if (!draft) return false;
      const id = decodeURIComponent(draft[1]), state = draftStore(form)?.getState();
      const promoted = state?.getDraftSession?.(id)?.promotedTo ?? state?.getPromotedDraftRedirect?.(id);
      return promoted?.environmentId === ref.environmentId && promoted?.threadId === ref.threadId;
    } catch { return false; }
  }
  function syncNativeStop() {
    const form = document.querySelector(formSelector);
    document.documentElement.classList.toggle("t3s-switching-chat",!!form && !ownsStop(form));
  }
  function clearChatControls() {
    shared.notes?.remove();
    shared.notes = null; shared.notesKey = "";
    if (shared.meter) shared.meter.style.visibility = "hidden";
    if (shared.stop) { shared.stop.hidden = true; shared.stop.remove(); shared.stop = null; }
    shared.signature = null;
  }
  function syncRoute() {
    if (shared.disposed || pageRoute() === shared.route) return;
    shared.route = pageRoute();
    shared.favToken++;
    shared.entered = Date.now();
    shared.sample = null;
    if (shared.notesBusy && !shared.notesBusy.sent) shared.notesBusy = null;
    clearTimeout(shared.retry);
    clearChatControls();
    closeMenu();
    syncNativeStop();
  }
  function protectStop(event) {
    const target = event.target?.closest?.("button.t3s-stop," + nativeStop);
    const form = target?.closest(formSelector);
    if (!form) return;
    syncRoute();
    const allowed = ownsStop(form) && (!target.classList.contains("t3s-stop") ||
      (target === shared.stop && !target.hidden && shared.sample?.running && editorMatch(form)));
    const grant = pressedStop;
    if (event.type === "pointerdown") pressedStop = {target,route: shared.route,allowed};
    else pressedStop = null;
    const moved = event.type === "click" && event.detail > 0 && grant &&
      (!grant.allowed || grant.route !== shared.route || grant.target !== target);
    if (!allowed || moved) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
  function protectStopKey(event) {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target?.closest?.('.xterm,[data-keybinding-capture],[role="dialog"],[role="menu"]') ||
        onScreen('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-slot="menu-popup"]')) return;
    const form = document.querySelector(formSelector);
    if (!form || (!form.querySelector(nativeStop) && !form.querySelector(".t3s-stop:not([hidden])"))) return;
    syncRoute();
    if (!ownsStop(form)) { event.preventDefault(); event.stopImmediatePropagation(); }
  }
  return { syncNativeStop, clearChatControls, syncRoute, protectStop, protectStopKey };
});
