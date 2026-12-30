
part("composer/favorite-switch", (use) => ({
  api, shared, wants, keep, later, onScreen, formSelector, modeProps, editorMatch, currentFavorites, pickerSelector,
  pickerFavorites, selectableFavorite
}) => {
  const { findProps, draftStore } = use("t3");
  const FAV_REASONING = new Set(["reasoningEffort", "effort", "reasoning", "variant", "reasoning_effort", "thinking_level", "thought_level", "thinking"]);
  const FAV_OVERLAYS = '[data-slot="dialog-popup"], [data-slot="command-dialog-popup"], [data-slot="sheet-popup"], [data-slot="menu-popup"], [data-slot="menu-sub-content"], [data-slot="select-popup"], [data-slot="popover-popup"], [role="alertdialog"], [role="listbox"]';
  function composerTraits(form, props) {
    const column = findProps(form, p => p.effortColumn?.props?.traits && typeof p.effortColumn.props.traits === "object");
    if (column) return column.effortColumn.props.traits;
    if (!props) return null;
    const instanceId = props.selectedInstanceId;
    return {
      provider: props.selectedProvider, instanceId, model: props.selectedModel, models: props.selectedProviderModels,
      modelOptions: props.composerModelOptions?.[instanceId], promptUltrathink: props.promptUltrathink,
      ...(props.routeKind === "server" ? { threadRef: props.routeThreadRef } : props.draftId ? { draftId: props.draftId } : {}),
    };
  }
  function highOptions(traits) {
    const caps = (Array.isArray(traits?.models) ? traits.models : []).find(m => m && m.slug === traits.model)?.capabilities;
    if (!Array.isArray(caps?.optionDescriptors)) return null;
    const descriptors = caps.optionDescriptors.flatMap(d => {
      if (!d || typeof d.id !== "string") return [];
      if (d.type !== "select" || d.id !== "agent") return [d];
      const options = (d.options ?? []).filter(o => o.id !== "plan");
      return options.length ? [{ ...d, options, currentValue: options.some(o => o.id === d.currentValue) ? d.currentValue : options.find(o => o.isDefault)?.id ?? options[0].id }] : [];
    });
    const valueIn = (list, id) => list.find(o => o && o.id === id)?.value;
    let picks = Array.isArray(traits.modelOptions) ? traits.modelOptions : [];
    if (valueIn(picks, "effort") === "ultracode" && descriptors.some(d => d.id === "ultracode" && d.type === "boolean")) {
      picks = [...picks.map(o => o.id === "effort" && o.value === "ultracode" ? { id: "effort", value: "xhigh" } : o),
        ...(valueIn(picks, "ultracode") === undefined ? [{ id: "ultracode", value: true }] : [])];
    }
    const isHigh = o => o && o.id === "high";
    const effort = descriptors.find(d => d.type === "select" && (d.role === "reasoning" || FAV_REASONING.has(d.id)) &&
      Array.isArray(d.options) && d.options.some(isHigh) && !d.promptInjectedValues?.includes("high"));
    if (!effort) return null;
    const primary = descriptors.find(d => d.type === "select");
    if (effort === primary && traits.promptUltrathink && traits.promptUltrathink !== "none") return null;
    const selectValue = (d, wanted) => {
      const fallback = d.currentValue ?? (d.options ?? []).find(o => o.isDefault)?.id;
      const valid = value => {
        const v = typeof value === "string" ? value.trim() : "";
        if (!v) return undefined;
        const options = d.options ?? [];
        if (!options.length) return v;
        if (d.promptInjectedValues?.includes(v) && options.some(o => o.id === v)) return options.find(o => o.isDefault)?.id;
        return options.some(o => o.id === v) ? v : undefined;
      };
      return valid(typeof wanted === "string" ? wanted : d.currentValue) ?? valid(d.currentValue) ?? fallback;
    };
    const next = [];
    let already = false;
    for (const d of descriptors) {
      const picked = valueIn(picks, d.id);
      if (d.type === "boolean") {
        const value = typeof picked === "boolean" ? picked : d.currentValue;
        if (typeof value === "boolean") next.push({ id: d.id, value });
        continue;
      }
      const value = selectValue(d, picked);
      if (d === effort) { already = value === "high"; next.push({ id: d.id, value: "high" }); continue; }
      if (typeof value === "string" || typeof value === "boolean") next.push({ id: d.id, value });
    }
    return already ? null : next;
  }
  function forceHigh(form, traits) {
    const next = highOptions(traits);
    if (!next) return false;
    if (typeof traits.onModelOptionsChange === "function") { traits.onModelOptionsChange(next); return true; }
    const target = traits.threadRef ?? traits.draftId;
    const store = target && draftStore(form);
    if (!store) return false;
    store.getState().setProviderModelOptions(target, traits.provider, next,
      { ...(traits.instanceId ? { instanceId: traits.instanceId } : {}), model: traits.model, persistSticky: true });
    traits.onDraftModelOptionsChange?.();
    return true;
  }
  const sameModel = (traits, model) => traits.model === model ||
    (Array.isArray(traits.models) && traits.models.some(m => m && m.slug === traits.model &&
      (m.name?.toLowerCase() === model.toLowerCase() || m.aliases?.some(a => String(a).toLowerCase() === model.toLowerCase()))));
  function flashModel() {
    const label = document.querySelector(`${formSelector} [data-chat-provider-model-picker-label]`);
    const button = label?.closest("button") ?? label;
    if (!button) return;
    button.classList.remove("t3s-fav-flash");
    void button.offsetWidth;
    button.classList.add("t3s-fav-flash");
    later(() => button.classList.remove("t3s-fav-flash"), 800);
  }
  function switchFavorite(index) {
    const form = document.querySelector(formSelector);
    if (!editorMatch(form)) return "unavailable";
    const props = form && modeProps(form);
    if (!props || typeof props.onProviderModelSelect !== "function") return "unavailable";
    if (props.modelPickerOpen) return "picker-open";
    const favorite = currentFavorites(form)[index];
    if (!favorite) return "no-favorite";
    const token = ++shared.favToken;
    props.onProviderModelSelect(favorite.provider, favorite.model, { focusComposer: false });
    const deadline = Date.now() + 1500;
    const settle = () => {
      if (token !== shared.favToken) return;
      const f = document.querySelector(formSelector);
      if (f !== form || !editorMatch(f)) return;
      const traits = f && composerTraits(f, modeProps(f));
      if (traits && traits.instanceId === favorite.provider && sameModel(traits, favorite.model)) {
        try { if (wants("favoriteHigh")) forceHigh(f, traits); } catch (error) { console.error("t3split favorite effort", error); }
        flashModel();
        return;
      }
      if (Date.now() < deadline) later(settle, 40);
    };
    later(settle, 0);
    return "switching";
  }
  keep(() => { delete api.switchFavorite; });
  api.switchFavorite = n => switchFavorite(Number(n) - 1);
  function favoriteKeys(event) {
    if (!wants("favoriteKeys")) return;
    const digit = /^Digit([1-9])$/.exec(event.code || "")?.[1] ?? (!event.code && /^[1-9]$/.test(event.key || "") ? event.key : null);
    if (!digit) return;
    if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.repeat || event.isComposing || event.defaultPrevented) return;
    if (shared.menu) return;
    const active = document.activeElement;
    if (active instanceof Element && active.closest('[data-terminal-owner], .xterm, [data-keybinding-capture]')) return;
    const form = document.querySelector(formSelector);
    const props = form && modeProps(form);
    if (!props || typeof props.onProviderModelSelect !== "function") return;
    if (document.querySelector(pickerSelector)) {
      const context = pickerFavorites(form);
      if (!context || !(active === document.body || context.picker.contains(active))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const favorite = context.favorites[Number(digit) - 1];
      if (selectableFavorite(context.props, favorite)) context.props.onInstanceModelChange(favorite.provider, favorite.model);
      return;
    }
    if (props.modelPickerOpen) return;
    if (onScreen(FAV_OVERLAYS)) return;
    if (!currentFavorites(form)[Number(digit) - 1]) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try { switchFavorite(Number(digit) - 1); } catch (error) { console.error("t3split favorite", error); }
  }
  return { favoriteKeys };
});
