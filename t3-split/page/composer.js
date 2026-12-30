
part("composer", (use) => function mountComposer(api, undo) {
  const { send: tell, scope } = use("kernel"), { keep, close, listen, later, watch } = scope(undo);
  const shared = {
    disposed: false,
    route: "", entered: 0,
    sample: null, retry: 0,
    meter: undefined, signature: undefined,
    notes: null, notesKey: "", notesBusy: null,
    stop: undefined, modeButton: undefined, menu: undefined, usageBar: null,
    mainFavorites: null, favoriteOrder: [], favToken: 0,
  };
  const box = { api, shared, tell, keep, listen, later, watch }, add = (make) => Object.assign(box, make(box));
  add(use("composer/common"));
  add(use("composer/usage-bar"));
  const { placeMenu, closeMenu, modeKeys, outsideClick } = add(use("composer/mode-menu"));
  const rootClasses = ["t3s-switching-chat", "t3s-mode-ready", "t3s-ubar-on", "t3s-thin"];
  keep(() => { document.documentElement.classList.remove(...rootClasses); closeMenu(); for (const el of [shared.modeButton, shared.meter, shared.stop, shared.usageBar]) el?.remove(); });
  keep(() => { shared.disposed = true; });
  add(use("composer/restore"));
  const { favoriteListKeys, pickerSearchChanged } = add(use("composer/favorites-list"));
  add(use("composer/draft-guard"));
  const { favoriteKeys } = add(use("composer/favorite-switch"));
  listen(window, "keydown", favoriteKeys, true);
  listen(window, "keydown", favoriteListKeys, true);
  listen(window, "input", pickerSearchChanged, true);
  listen(window, "keydown", modeKeys, true);
  listen(window, "pointerdown", outsideClick, true);
  listen(window, "resize", placeMenu);
  listen(window, "blur", closeMenu);
  listen(window, "hashchange", closeMenu);
  const { syncRoute, protectStop, protectStopKey } = add(use("composer/stop"));
  add(use("composer/notes"));
  if (window.navigation) listen(window.navigation, "currententrychange", syncRoute);
  listen(window, "hashchange",syncRoute);
  listen(window, "popstate",syncRoute);
  listen(window, "click",protectStop,true);
  listen(window, "pointerdown",protectStop,true);
  listen(window, "keydown",protectStopKey,true);
  add(use("composer/meter"));
  add(use("composer/scroll"));
  add(use("composer/paste"));
  return close;
});
