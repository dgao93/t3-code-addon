
part("composer/favorites-list", (use) => ({
  shared, wants, tell, keep, watch, formSelector, element, CLAUDE_ICON, GPT_ICON, AG_ICON
}) => {
  const t3 = use("t3");
  const validFavorites = list => Array.isArray(list) && list.every(f => f && typeof f.provider === "string" && typeof f.model === "string");
  function liveFavorites(form) {
    const found = [];
    const consider = value => {
      try {
        if (value && typeof value === "object" && !Array.isArray(value) && "providerModelPreferences" in value &&
            validFavorites(value.favorites) && value.favorites.length) found.push(value.favorites);
      } catch {}
    };
    t3.above(form, (fiber) => {
      try {
        consider(fiber.memoizedProps?.settings);
        for (const cells of t3.cells(fiber)) cells.forEach(consider);
        t3.hooks(fiber, (value) => { consider(value); });
      } catch {}
    }, 300);
    if (!found.length) return null;
    const key = list => JSON.stringify(list.map(f => [f.provider, f.model]));
    return found.every(list => key(list) === key(found[0])) ? found[0] : null;
  }
  function currentFavorites(form) {
    const favorites = liveFavorites(form) ?? (validFavorites(shared.mainFavorites) ? shared.mainFavorites : []);
    const byKey = new Map(favorites.map(favorite => [favoriteKey(favorite), favorite]));
    return [...new Set([...shared.favoriteOrder, ...byKey.keys()])].map(key => byKey.get(key)).filter(Boolean);
  }
  const favoriteKey = favorite => JSON.stringify([favorite.provider, favorite.model]);
  const pickerSelector = '[data-model-picker-content]';
  function pickerFavorites(form) {
    const picker = document.querySelector(pickerSelector);
    if (!picker || !form || !picker.querySelector('[data-model-picker-provider="favorites"] [aria-pressed="true"]') ||
        picker.querySelector('input')?.value.trim()) return null;
    return t3.above(picker, ({ memoizedProps: props }) => {
      if (typeof props?.onInstanceModelChange !== "function" || !(props.modelOptionsByInstance instanceof Map)) return undefined;
      const favorites = currentFavorites(form);
      return favorites.length ? { picker, props, favorites } : null;
    }, 60) ?? null;
  }
  function selectableFavorite(props, favorite) {
    if (!favorite || props.getModelDisabledReason?.(favorite.provider, favorite.model)) return false;
    return props.modelOptionsByInstance.get(favorite.provider)?.some(model => model.slug === favorite.model && !model.isUnavailable);
  }
  let favoriteView = null;
  function removeFavoriteView() {
    if (!favoriteView) return;
    const { list, nativeList, search, controls } = favoriteView;
    nativeList.removeAttribute("data-t3s-native-favorites");
    if (search?.getAttribute("aria-controls") === list.id) {
      if (controls === null) search.removeAttribute("aria-controls");
      else search.setAttribute("aria-controls", controls);
      search.removeAttribute("aria-activedescendant");
    }
    list.remove();
    favoriteView = null;
  }
  const nativeFavoriteProps = (row) => t3.above(row, ({ memoizedProps: p }) => typeof p?.slug === "string" && typeof p.instanceId === "string" ? p : undefined, 20) ?? null;
  function highlightFavorite(view, row, scroll = false) {
    view.active?.removeAttribute("data-active");
    view.active = row;
    if (!row) { view.search?.removeAttribute("aria-activedescendant"); return; }
    row.setAttribute("data-active", "");
    view.search?.setAttribute("aria-activedescendant", row.id);
    if (scroll) row.scrollIntoView({ block: "nearest" });
  }
  function favoriteListEvents(view) {
    const { list } = view;
    const rowOf = event => event.target instanceof Element ? event.target.closest("[data-favorite-key]") : null;
    const beforeMidpoint = (event, row) => {
      const bounds = row.getBoundingClientRect();
      return event.clientY < bounds.top + bounds.height / 2;
    };
    const clearDrag = () => {
      view.from?.removeAttribute("data-dragging");
      view.target?.removeAttribute("data-drop");
      view.from = view.target = null;
    };
    list.addEventListener("pointerover", event => {
      const row = rowOf(event);
      if (!view.from && row && row.getAttribute("aria-disabled") !== "true") highlightFavorite(view, row);
    });
    list.addEventListener("dragstart", event => {
      const row = rowOf(event);
      if (!row || !event.dataTransfer) return;
      view.from = row;
      row.setAttribute("data-dragging", "");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-t3-favorite", row.dataset.favoriteKey);
    });
    list.addEventListener("dragover", event => {
      if (!view.from) return;
      event.preventDefault();
      view.target?.removeAttribute("data-drop");
      view.target = rowOf(event);
      if (!view.target || view.from === view.target) return;
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      view.target.setAttribute("data-drop", beforeMidpoint(event, view.target) ? "before" : "after");
    });
    list.addEventListener("dragleave", event => {
      if (!(event.relatedTarget instanceof Node) || !list.contains(event.relatedTarget)) {
        view.target?.removeAttribute("data-drop");
        view.target = null;
      }
    });
    list.addEventListener("drop", event => {
      if (!view.from) return;
      event.preventDefault();
      const from = view.from.dataset.favoriteKey;
      const targetRow = rowOf(event);
      clearDrag();
      const target = targetRow?.dataset.favoriteKey;
      if (!target || target === from) return;
      const order = view.favorites.map(favoriteKey).filter(key => key !== from);
      const at = order.indexOf(target);
      if (at < 0) return;
      order.splice(at + (beforeMidpoint(event, targetRow) ? 0 : 1), 0, from);
      shared.favoriteOrder = order;
      tell({ t: "favorite-order", order });
      paintPickerShortcuts();
    });
    list.addEventListener("dragend", clearDrag);
    list.addEventListener("click", event => {
      const row = rowOf(event);
      if (!row || view.from) return;
      const favorite = view.favorites.find(item => favoriteKey(item) === row.dataset.favoriteKey);
      if (!favorite) return;
      if (event.target.closest(".t3s-favorite-remove")) {
        view.toggle?.(favorite.provider, favorite.model);
      } else if (selectableFavorite(view.props, favorite)) {
        view.props.onInstanceModelChange(favorite.provider, favorite.model);
      }
    });
  }
  function favoriteIcon(provider, nativeIcon) {
    const icon = element("span", "t3s-favorite-icon");
    icon.setAttribute("aria-hidden", "true");
    if (nativeIcon) icon.append(nativeIcon.cloneNode(true));
    else if (provider === "claudeAgent") icon.innerHTML = CLAUDE_ICON;
    else if (provider === "codex") icon.innerHTML = GPT_ICON;
    else if (provider === "antigravity") icon.innerHTML = AG_ICON;
    return icon;
  }
  function paintFavoriteList(context) {
    const nativeList = context?.picker.querySelector('[role="listbox"]:not(.t3s-favorites)');
    if (!nativeList) { removeFavoriteView(); return false; }
    const nativeRows = nativeList.querySelectorAll('[role="option"]');
    if (!nativeRows.length && favoriteView?.nativeList !== nativeList) return false;
    if (favoriteView?.nativeList !== nativeList || !favoriteView.list.isConnected) {
      removeFavoriteView();
      const list = element("div", "t3s-favorites");
      list.id = "t3s-ordered-favorites";
      list.setAttribute("role", "listbox");
      list.setAttribute("aria-label", "Favorite models");
      const search = context.picker.querySelector("input");
      favoriteView = { list, nativeList, search, controls: search?.getAttribute("aria-controls") ?? null, icons: new Map() };
      favoriteListEvents(favoriteView);
      nativeList.before(list);
    }
    const view = favoriteView;
    view.favorites = context.favorites;
    view.props = context.props;
    for (const row of nativeRows) {
      const props = nativeFavoriteProps(row);
      if (!props) continue;
      if (typeof props.onToggleFavorite === "function") view.toggle = props.onToggleFavorite;
      const first = row.firstElementChild;
      const icon = first?.matches("svg, img") ? first : first?.querySelector("svg, img");
      if (icon && !view.icons.has(props.instanceId)) view.icons.set(props.instanceId, icon.cloneNode(true));
    }
    nativeList.setAttribute("data-t3s-native-favorites", "");
    view.search?.setAttribute("aria-controls", view.list.id);
    const rows = context.favorites.map((favorite, index) => {
      const option = context.props.modelOptionsByInstance.get(favorite.provider)?.find(model => model.slug === favorite.model);
      const selected = context.props.activeInstanceId === favorite.provider && context.props.model === favorite.model;
      return { favorite, index, name: option?.name ?? favorite.model, selected, disabled: !selectableFavorite(context.props, favorite) };
    });
    const signature = JSON.stringify([rows, Boolean(view.toggle), [...view.icons.keys()]]);
    if (view.signature === signature || view.from) return true;
    view.signature = signature;
    const activeKey = view.active?.dataset.favoriteKey;
    const scroll = view.list.scrollTop;
    view.list.replaceChildren(...rows.map(({ favorite, index, name, selected, disabled }) => {
      const row = element("div", "t3s-favorite-row");
      row.id = `${view.list.id}-${index + 1}`;
      row.dataset.favoriteKey = favoriteKey(favorite);
      row.draggable = true;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(selected));
      row.setAttribute("aria-disabled", String(disabled));
      const icon = favoriteIcon(favorite.provider, view.icons.get(favorite.provider));
      row.append(icon, element("span", "t3s-favorite-name", name));
      if (view.toggle) {
        const remove = element("button", "t3s-favorite-remove", "★");
        remove.type = "button";
        remove.title = `Remove ${name} from Favorites`;
        remove.setAttribute("aria-label", remove.title);
        row.append(remove);
      }
      if (index < 9 && wants("favoriteKeys")) row.append(element("kbd", "t3s-favorite-shortcut", `Ctrl+${index + 1}`));
      return row;
    }));
    const enabled = Array.from(view.list.querySelectorAll('[aria-disabled="false"]'));
    highlightFavorite(view, enabled.find(row => row.dataset.favoriteKey === activeKey) ?? enabled.find(row => row.getAttribute("aria-selected") === "true"));
    view.list.scrollTop = scroll;
    return true;
  }
  function favoriteListKeys(event) {
    const view = favoriteView;
    if (!view?.list.isConnected || event.target !== view.search || view.search.value.trim() ||
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing || event.defaultPrevented) return;
    const { key } = event;
    if (key !== "ArrowUp" && key !== "ArrowDown" && key !== "Enter") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (key === "Enter") { if (!event.repeat) view.active?.click(); return; }
    const rows = Array.from(view.list.querySelectorAll('[aria-disabled="false"]'));
    if (!rows.length) return;
    const index = rows.indexOf(view.active);
    const step = key === "ArrowDown" ? 1 : -1;
    const next = index < 0 ? (step === 1 ? 0 : rows.length - 1) : (index + step + rows.length) % rows.length;
    highlightFavorite(view, rows[next], true);
  }
  function paintPickerShortcuts() {
    if (shared.disposed) return;
    const form = document.querySelector(formSelector);
    const context = pickerFavorites(form);
    if (paintFavoriteList(context)) return;
    const rows = document.querySelectorAll(`${pickerSelector} [role="option"]`);
    for (const row of rows) {
      let label = row.querySelector(".t3s-favorite-shortcut");
      let index = -1;
      if (context && row.getAttribute("aria-disabled") !== "true") {
        const props = nativeFavoriteProps(row);
        if (props) {
          index = context.favorites.findIndex(f => f.provider === props.instanceId && f.model === props.slug);
          if (index >= 9 || !selectableFavorite(context.props, context.favorites[index])) index = -1;
        }
      }
      row.toggleAttribute("data-t3s-favorite-shortcuts", Boolean(context) && wants("favoriteKeys"));
      if (index < 0 || !wants("favoriteKeys")) { label?.remove(); continue; }
      if (!label) {
        const nativeLabel = row.querySelector("kbd");
        label = element("kbd", "t3s-favorite-shortcut");
        (nativeLabel?.parentElement ?? row.lastElementChild ?? row).append(label);
      }
      const text = `Ctrl+${index + 1}`;
      if (label.textContent !== text) label.textContent = text;
    }
  }
  let pickerPaintFrame = 0;
  keep(() => {
    cancelAnimationFrame(pickerPaintFrame);
    removeFavoriteView();
    document.querySelectorAll("[data-t3s-favorite-shortcuts]").forEach(row => row.removeAttribute("data-t3s-favorite-shortcuts"));
    document.querySelectorAll(".t3s-favorite-shortcut").forEach(label => label.remove());
  });
  const pickerObserver = new MutationObserver(() => {
    if (!pickerPaintFrame && (favoriteView || document.querySelector(pickerSelector))) pickerPaintFrame = requestAnimationFrame(() => {
      pickerPaintFrame = 0;
      paintPickerShortcuts();
    });
  });
  watch(pickerObserver, document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed", "aria-disabled"] });
  function pickerSearchChanged(event) {
    if (event.target instanceof Element && event.target.closest(pickerSelector)) queueMicrotask(paintPickerShortcuts);
  }
  return {
    validFavorites, currentFavorites, pickerSelector, pickerFavorites, selectableFavorite, favoriteListKeys,
    paintPickerShortcuts, pickerSearchChanged
  };
});
