
part("sidebar/settings", (use) => (S) => {
  const W = window, options = use("options"), { send } = use("kernel");
  let box = null, back = null, before = null, lone = null, missedAt = 0, asked = {};
  const now = () => ({ ...W.__t3split?.options, ...asked });
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };
  function set(change) {
    Object.assign(asked, change);
    send({ t: "settings", set: change });
    for (const input of box?.querySelectorAll("input") ?? []) input.checked = options.isOn(now(), input.name);
    S.later(S.queue, 300);
    S.later(() => { for (const name in change) if (asked[name] === change[name]) delete asked[name]; for (const input of box?.querySelectorAll("input") ?? []) input.checked = options.isOn(now(), input.name); S.queue(); }, 2500);
  }
  function row(name, words, help) {
    const label = make("label", "t3o-row"), input = make("input"), text = make("span", "", words);
    input.type = "checkbox";
    input.name = name;
    input.checked = options.isOn(now(), name);
    input.addEventListener("change", () => set({ [name]: input.checked }));
    if (help) text.append(make("small", "", help));
    label.append(input, text);
    return label;
  }
  function closeSettings() {
    if (!box) return;
    box.remove();
    box = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
    back = null;
    S.queue();
  }
  function openSettings(from) {
    if (box) return;
    back = from;
    box = make("div", "t3o");
    const noTabs = !S.folderList();
    const win = make("div", "t3o-box"), head = make("div", "t3o-head"), list = make("div", "t3o-list"), foot = make("div", "t3o-foot");
    win.tabIndex = -1;
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-modal", "true");
    win.setAttribute("aria-label", "Add-on settings");
    box.setAttribute("data-keybinding-capture", "");
    const button = (words, act) => { const b = make("button", "", words); b.type = "button"; b.addEventListener("click", act); return b; };
    head.append(make("h2", "", "Add-on settings"));
    if (noTabs) list.append(make("p", "", "The sidebar tabs need T3's own setting \"Boring sidebar\", in T3 under Settings > Labs, and at least one project."));
    for (const [title, rows] of options.GROUPS) {
      list.append(make("h3", "", title), ...rows.map(([name, words, help]) => row(name, words, help)));
      if (title !== options.GROUPS[0][0]) continue;
      const ais = W.__t3split?.ais ?? [];
      list.append(make("h3", "", "AIs on the usage bar"), make("p", "", ais.length ? "Only AIs that are set up in T3 are listed." : "T3 has not said yet which AIs are set up."),
        ...ais.map(([driver, name]) => row(`usage.${driver}`, name, "")));
    }
    const undo = button("Undo", () => { set(before); undo.hidden = true; }), pick = (change) => {
      if (undo.hidden) before = { preset: now().preset === "simple" ? "simple" : "all", ...Object.fromEntries([...box.querySelectorAll("input")].map((input) => [input.name, input.checked])) };
      set(change);
      undo.hidden = false;
    };
    undo.hidden = true;
    foot.append(button("Simple set", () => pick(options.simple)),
      button("Full set", () => pick({ ...options.full, ...Object.fromEntries((W.__t3split?.ais ?? []).map(([driver]) => [`usage.${driver}`, true])) })), undo, button("Done", closeSettings));
    win.append(head, list, foot);
    box.append(win);
    document.body.append(box);
    box.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); S.holdEscape(); closeSettings(); return; }
      if (event.key !== "Tab") return;
      const stops = [...box.querySelectorAll("input,button")], at = stops.indexOf(document.activeElement), next = at + (event.shiftKey ? -1 : 1);
      if (at < 0 || !stops[next]) { event.preventDefault(); stops[event.shiftKey ? stops.length - 1 : 0].focus(); }
    });
    box.addEventListener("focusout", (event) => {
      if (!event.relatedTarget) S.later(() => { if (box && document.hasFocus() && !box.contains(document.activeElement)) win.focus({ preventScroll: true }); }, 0);
    });
    box.addEventListener("pointerdown", (event) => { if (event.target === box) closeSettings(); });
    foot.lastElementChild.focus({ preventScroll: true });
  }
  function loneSettings(missing) {
    const bar = missing && document.querySelector('[data-slot="sidebar-container"]')?.getBoundingClientRect();
    if (!missing) missedAt = 0; else if (!missedAt) missedAt = Date.now();
    if (!bar || bar.right < 120 || Date.now() - missedAt < 5000) { lone?.remove(); lone = null; return; }
    if (lone?.isConnected) return;
    lone = make("button", "t3o-lone", "Add-on settings");
    lone.type = "button";
    lone.addEventListener("click", () => openSettings(lone));
    document.body.append(lone);
  }
  return { openSettings, closeSettings, loneSettings };
});
