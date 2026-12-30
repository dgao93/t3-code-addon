
part("composer/meter", (use) => ({
  api, shared, keep, wants, formSelector, nativeStop, editorMatch, element, percent, CLAUDE_ICON, GPT_ICON, AG_ICON,
  paintUsageBar, paintModeButton, closeMenu, validFavorites, pickerSelector, paintPickerShortcuts, bindDraftSaves,
  syncNativeStop, clearChatControls, syncRoute, pickedModel, pickedAi, paintNotes
}) => {
  const { CLEAR_SOON, CLEAR_NOW } = use("rules");
  let latest = 0;
  keep(() => { delete api.updateComposer; });
  api.updateComposer = (snapshot) => {
    syncRoute();
    if (shared.disposed || snapshot.generation !== api.gen || snapshot.sequence <= latest) return;
    latest = snapshot.sequence;
    if (snapshot?.limits?.options) { api.options = snapshot.limits.options; api.ais = snapshot.limits.ais; api.drivers = snapshot.limits.drivers; }
    if (validFavorites(snapshot?.limits?.favorites)) shared.mainFavorites = snapshot.limits.favorites;
    if (Array.isArray(snapshot?.limits?.favoriteOrder)) shared.favoriteOrder = snapshot.limits.favoriteOrder;
    if (document.querySelector(pickerSelector)) paintPickerShortcuts();
    try { paintUsageBar(snapshot.limits); } catch (error) { console.error("t3split usage bar", error); }
    if (snapshot.route !== shared.route || snapshot.sampledAt < shared.entered) return;
    for (const k of ["running", "background"]) snapshot[k] ??= shared.sample?.[k] ?? false;
    shared.sample = snapshot;
    clearTimeout(shared.retry);
    paintChat(snapshot);
  };
  let asksKept = { hash: null, asks: false };
  function lastReplyAsks() {
    const tl = Array.from(document.querySelectorAll(".messages-timeline-scroll")).find((el) => el.clientHeight > 0 && el.querySelector("[data-message-role]"));
    if (!tl) return asksKept.hash === location.hash && asksKept.asks;
    if (tl.scrollHeight - tl.clientHeight - tl.scrollTop > 120) return asksKept.hash === location.hash && asksKept.asks;
    let low = null, lowTop = -Infinity;
    for (const row of tl.querySelectorAll("[data-message-role]")) {
      const r = row.getBoundingClientRect();
      if (r.height && r.top > lowTop) { low = row; lowTop = r.top; }
    }
    let asks = false;
    if (low && low.getAttribute("data-message-role") === "assistant") {
      const blocks = low.querySelectorAll(".chat-markdown :is(p, li, pre, table, h1, h2, h3, h4, h5, h6, blockquote)");
      const end = blocks[blocks.length - 1];
      asks = !!end && end.matches("p, li, li *") && !end.closest("pre, table") && /\?(?=[\s"')\]*_]|$)/.test(end.textContent || "");
    }
    asksKept = { hash: location.hash, asks };
    return asks;
  }
  function showItem(name, icon, context) {
    const row = element("span", "t3s-meter-item");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", `${name} context`);
    const mark = element("span", "t3s-provider");
    if (icon) mark.innerHTML = icon; else mark.textContent = name;
    row.append(mark);
    const group = element("span", "t3s-context");
    const pct = context ? Math.max(0, Math.min(100, context.used / context.win * 100)) : null;
    const bar = element("span", "t3s-context-track");
    bar.setAttribute("role", "meter");
    bar.setAttribute("aria-label", `${name} context`);
    if (pct !== null) {
      const fill = element("span", "t3s-context-fill");
      fill.style.width = `${pct}%`;
      fill.style.backgroundColor = pct >= CLEAR_NOW ? "#E5534B" : pct >= CLEAR_SOON ? "#E19A2B" : "#3FA96B";
      bar.setAttribute("aria-valuenow", String(Math.round(pct)));
      const info = `${context.used.toLocaleString()} of ${context.win.toLocaleString()} tokens`;
      bar.setAttribute("aria-valuetext", info);
      row.title = `${name} context: ${context.last ? `last used, ${info}` : info}`;
      bar.append(fill);
    } else {
      bar.setAttribute("aria-hidden", "true");
      row.title = `No ${name} context in this chat now`;
    }
    for (const threshold of wants("clearReminder") ? [CLEAR_SOON, CLEAR_NOW] : []) {
      if (pct !== null && pct >= threshold) continue;
      const tick = element("span", "t3s-context-tick");
      tick.style.left = `${threshold}%`;
      bar.append(tick);
    }
    group.append(bar, element("strong", "", pct === null ? "–" : percent(pct)));
    if (context?.last) group.append(element("span", "t3s-last-context", "Last"));
    if (pct !== null && !context.last && pct >= CLEAR_SOON && wants("clearReminder")) {
      const urgent = pct >= CLEAR_NOW;
      const note = element("span", `t3s-clear${urgent ? " t3s-clear-now" : ""}`);
      note.append(element("span", "t3s-clear-full", urgent ? "full, start a fresh chat" : "start fresh at the next break"),
        element("span", "t3s-clear-short", urgent ? "start fresh" : "nearly full"));
      group.append(note);
    }
    row.append(group);
    return row;
  }
  function paintChat(snapshot) {
    syncRoute();
    if (shared.disposed || shared.sample !== snapshot) return;
    const form = document.querySelector(formSelector);
    bindDraftSaves(form);
    const matched = editorMatch(form);
    syncNativeStop();
    if (!matched) {
      clearChatControls();
      if (!form) { closeMenu(); document.documentElement.classList.remove("t3s-mode-ready"); }
      if ((form || shared.route.startsWith("#/draft/") || /^#\/[a-f0-9-]{36}\//i.test(shared.route)) && Date.now() - snapshot.sampledAt < 800)
        shared.retry = setTimeout(() => paintChat(snapshot), 60);
      return;
    }
    try { paintModeButton(form); } catch (error) { document.documentElement.classList.remove("t3s-mode-ready"); console.error("t3split mode button", error); }
    if (shared.menu && !shared.modeButton?.isConnected) closeMenu();
    const surface = form.querySelector("[data-chat-composer-surface]");
    if (surface && shared.stop?.parentElement !== surface) {
      shared.stop?.remove();
      shared.stop = element("button", "t3s-stop");
      shared.stop.type = "button";
      shared.stop.setAttribute("aria-label", "Stop generation");
      shared.stop.title = "Stop generation (Esc)";
      shared.stop.hidden = true;
      const owner = shared.stop;
      shared.stop.addEventListener("click", () => {
        if (shared.disposed || owner !== shared.stop || owner.hidden || !shared.sample?.running || !editorMatch(form) ||
            !owner.isConnected || document.querySelector(formSelector) !== form ||
            form.querySelector("[data-pending-user-input-dismiss], [data-pending-user-input-toggle]")) return;
        const button = form.querySelector(nativeStop);
        if (button) button.click();
        else owner.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
      });
      surface.append(shared.stop);
    }
    const thin = !!surface && getComputedStyle(surface).display === "grid";
    document.documentElement.classList.toggle("t3s-thin", thin);
    shared.stop?.toggleAttribute("data-corner", !thin);
    const pendingInput = form.querySelector("[data-pending-user-input-dismiss], [data-pending-user-input-toggle]");
    const draftTyped = (f) => { const ed = f.querySelector(".composer-tiptap") || f.querySelector('textarea, [contenteditable="true"]'); return !!ed && ((ed.value ?? ed.textContent) || "").trim().length > 0; };
    const busy = !pendingInput && (snapshot.running || Boolean(form.querySelector(nativeStop)));
    if (shared.stop) shared.stop.hidden = !busy;
    if (!wants("contextBox")) {
      shared.meter?.remove();
      shared.meter = undefined;
      return;
    }
    if (shared.meter?.parentElement !== form) {
      shared.meter?.remove();
      shared.meter = element("div", "t3s-meter");
      shared.meter.setAttribute("role", "group");
      form.prepend(shared.meter);
      shared.signature = null;
    }
    const waiting = !busy && !pendingInput && Boolean(snapshot.background);
    shared.meter.style.visibility = "";
    shared.meter.toggleAttribute("data-busy", busy);
    shared.meter.toggleAttribute("data-waiting", waiting);
    shared.meter.toggleAttribute("data-asking", !busy && !draftTyped(form) && (Boolean(pendingInput) || lastReplyAsks()));
    shared.meter.setAttribute("aria-label", busy ? "Context and usage, agent working" :
      waiting ? "Context and usage, background work still running" : "Context and usage, ready");
    const picked = pickedModel(form), ai = pickedAi(form), here = snapshot.context.other;
    const shown = `${picked}|${picked === "other" ? ai.id + ai.name : JSON.stringify(api.ais)}|${wants("clearReminder")}|${snapshot.signature}`;
    if (shared.signature === shown) { paintNotes(snapshot); return; }
    shared.signature = shown;
    const grid = element("div", "t3s-meter-grid");
    grid.append(element("span", "t3s-context-label", "Context"),
      ...[["claude", "Claude", CLAUDE_ICON, "claudeAgent"], ["codex", "GPT", GPT_ICON, "codex"], ["antigravity", "Antigravity", AG_ICON, "antigravity"]]
        .filter(([id, , , driver]) => picked === id || picked === "all" && (!api.ais || api.ais.some(([d]) => d === driver))).map(([id, name, icon]) => showItem(name, icon, snapshot.context[id])),
      ...(picked === "other" ? [showItem(ai.name, "", here?.driver === ai.driver && here.win ? here : null)] : []));
    grid.toggleAttribute("data-one", picked !== "all");
    shared.meter.replaceChildren(grid);
    paintNotes(snapshot, true);
  }
});
