
part("composer/mode-menu", (use) => ({
  api, shared, later, wants, onScreen, formSelector, modeProps, editorOf, editorMatch, element
}) => {
  const MODES = [
    { mode: "auto", label: "Auto", desc: "The agent handles permission decisions", badge: "Recommended" },
    { mode: "approval-required", label: "Manual", desc: "Always ask before making changes" },
    { mode: "auto-accept-edits", label: "Accept edits", desc: "Automatically accept all file edits" },
    { mode: "full-access", label: "Bypass permissions", desc: "Accepts all permissions" },
  ];
  let menuIndex = 0;
  function modeItems(props) {
    return MODES.map(item => {
      const option = props?.compatibleRuntimeModeOptions.find(o => o.mode === item.mode);
      return { ...item, disabled: !option ? "Not available in this chat" : option.disabledReason || null };
    });
  }
  function paintModeButton(form) {
    if (!wants("modeMenu")) {
      document.documentElement.classList.remove("t3s-mode-ready");
      if (shared.modeButton) { closeMenu(); shared.modeButton.remove(); shared.modeButton = undefined; }
      return;
    }
    const controls = form.querySelector("[data-chat-composer-footer-controls]");
    if (!controls) { document.documentElement.classList.remove("t3s-mode-ready"); return; }
    if (shared.modeButton?.parentElement !== controls) {
      closeMenu();
      shared.modeButton?.remove();
      shared.modeButton = element("button", "t3s-mode");
      shared.modeButton.type = "button";
      shared.modeButton.setAttribute("aria-haspopup", "menu");
      shared.modeButton.setAttribute("aria-expanded", "false");
      shared.modeButton.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (shared.menu) closeMenu(); else openMenu();
      });
      controls.append(shared.modeButton);
    }
    const props = modeProps(form);
    const label = props ? MODES.find(m => m.mode === props.compatibleRuntimeMode)?.label ?? props.compatibleRuntimeMode : "Mode unavailable";
    document.documentElement.classList.toggle("t3s-mode-ready", Boolean(props));
    if (shared.modeButton.textContent !== label) shared.modeButton.textContent = label;
    shared.modeButton.setAttribute("aria-label", `Permission mode: ${label}`);
    shared.modeButton.title = `Permission mode (${wants("modeCycle") ? "Shift+Tab steps through them, " : ""}Ctrl+Shift+A opens)`;
  }
  function setMode(mode) {
    const form = document.querySelector(formSelector);
    if (!editorMatch(form)) return false;
    const props = form && modeProps(form);
    const item = modeItems(props).find(m => m.mode === mode);
    if (!props || !item || item.disabled) return false;
    props.handleRuntimeModeChange(mode);
    for (const wait of [50, 400]) later(() => { const f = document.querySelector(formSelector); if (f) paintModeButton(f); }, wait);
    return true;
  }
  function pick(mode) {
    if (!setMode(mode)) return;
    closeMenu();
    editorOf()?.focus();
  }
  function paintMenu() {
    if (!shared.menu) return;
    const form = document.querySelector(formSelector);
    const props = form && modeProps(form);
    const items = modeItems(props);
    const list = element("div", "t3s-mode-list");
    list.append(element("div", "t3s-mode-head", "Mode"));
    items.forEach((item, index) => {
      const row = element("div", "t3s-mode-item");
      row.id = `t3s-mode-${item.mode}`;
      row.tabIndex = -1;
      row.setAttribute("role", "menuitemradio");
      row.setAttribute("aria-checked", String(item.mode === props?.compatibleRuntimeMode));
      if (item.disabled) { row.setAttribute("aria-disabled", "true"); row.title = item.disabled; }
      if (index === menuIndex) row.setAttribute("data-active", "");
      const text = element("div", "t3s-mode-text");
      const title = element("div", "t3s-mode-title");
      title.append(element("span", "t3s-mode-name", item.label));
      if (item.badge) title.append(element("span", "t3s-mode-badge", item.badge));
      if (item.mode === props?.defaultRuntimeMode) title.append(element("span", "t3s-mode-badge", "Default"));
      text.append(title, element("div", "t3s-mode-desc", item.desc));
      const check = element("span", "t3s-mode-check", item.mode === props?.compatibleRuntimeMode ? "✓" : "");
      row.append(text, check, element("span", "t3s-mode-num", String(index + 1)));
      row.addEventListener("pointerenter", () => { menuIndex = index; for (const r of list.querySelectorAll(".t3s-mode-item")) r.toggleAttribute("data-active", r === row); });
      row.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        pick(item.mode);
      });
      list.append(row);
    });
    shared.menu.replaceChildren(list);
    const active = items[menuIndex];
    if (active) editorOf()?.setAttribute("aria-activedescendant", `t3s-mode-${active.mode}`);
  }
  function placeMenu() {
    if (!shared.menu || !shared.modeButton?.isConnected) return closeMenu();
    const rect = shared.modeButton.getBoundingClientRect();
    const width = Math.min(456, window.innerWidth - 24);
    shared.menu.style.width = `${width}px`;
    shared.menu.style.left = `${Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))}px`;
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    shared.menu.style.bottom = `${bottom}px`;
    shared.menu.style.maxHeight = `${Math.max(120, window.innerHeight - bottom - 12)}px`;
  }
  function openMenu() {
    const form = document.querySelector(formSelector);
    if (!form) return;
    paintModeButton(form);
    if (!shared.modeButton?.isConnected) return;
    const props = modeProps(form);
    const items = modeItems(props);
    menuIndex = Math.max(0, items.findIndex(m => m.mode === props?.compatibleRuntimeMode));
    shared.menu = element("div", "t3s-mode-menu");
    shared.menu.setAttribute("role", "menu");
    shared.menu.setAttribute("aria-label", "Permission mode");
    shared.menu.tabIndex = -1;
    shared.menu.addEventListener("pointerdown", event => event.preventDefault());
    shared.menu.setAttribute("data-slot", "menu-popup");
    shared.menu.setAttribute("data-open", "");
    document.body.append(shared.menu);
    shared.modeButton.setAttribute("aria-expanded", "true");
    paintMenu();
    placeMenu();
  }
  function closeMenu() {
    if (shared.menu) editorOf()?.removeAttribute("aria-activedescendant");
    shared.menu?.remove();
    shared.menu = null;
    shared.modeButton?.setAttribute("aria-expanded", "false");
  }
  function cycleMode() {
    const form = document.querySelector(formSelector);
    const props = form && modeProps(form);
    if (!props) return;
    const items = modeItems(props);
    const start = items.findIndex(m => m.mode === props.compatibleRuntimeMode);
    for (let step = 1; step <= items.length; step++) {
      const next = items[(start + step + items.length) % items.length];
      if (!next.disabled) { setMode(next.mode); return; }
    }
  }
  function modeKeys(event) {
    if (!wants("modeMenu")) return;
    if (event.repeat && !shared.menu) return;
    const swallow = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (shared.menu) {
      const form = document.querySelector(formSelector);
      const items = modeItems(form && modeProps(form));
      if (event.key === "Escape") {
        closeMenu();
        if (event.isTrusted) { swallow(); editorOf()?.focus(); if (typeof api.holdEscape === "function") api.holdEscape(); }
        return;
      }
      if (/^[1-4]$/.test(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey) {
        swallow();
        pick(items[Number(event.key) - 1]?.mode);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        swallow();
        const step = event.key === "ArrowDown" ? 1 : -1;
        for (let i = 0; i < items.length; i++) {
          menuIndex = (menuIndex + step + items.length) % items.length;
          if (!items[menuIndex].disabled) break;
        }
        paintMenu();
        return;
      }
      if (event.key === "Enter") { swallow(); pick(items[menuIndex]?.mode); return; }
      if (event.key === "Tab") { swallow(); closeMenu(); return; }
    }
    const readable = () => { const form = document.querySelector(formSelector); return Boolean(form && modeProps(form)); };
    if (event.code === "KeyA" && event.ctrlKey && event.shiftKey && !event.altKey && !event.repeat && readable()) {
      swallow();
      if (shared.menu) closeMenu(); else openMenu();
      return;
    }
    if (wants("modeCycle") && event.key === "Tab" && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !event.repeat && !event.isComposing) {
      const active = document.activeElement;
      const popup = onScreen('[data-slot="menu-popup"][data-open], [role="listbox"]', shared.menu);
      if (!popup && active instanceof Element && active.closest(`${formSelector} [contenteditable="true"]`) && readable()) { swallow(); cycleMode(); }
    }
  }
  function outsideClick(event) {
    if (!shared.menu) return;
    if (event.target instanceof Node && (shared.menu.contains(event.target) || shared.modeButton?.contains(event.target))) return;
    closeMenu();
  }
  return { paintModeButton, placeMenu, closeMenu, modeKeys, outsideClick };
});
