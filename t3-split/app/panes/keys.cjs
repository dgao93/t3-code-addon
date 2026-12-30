"use strict";
const { isOn } = require("../settings.cjs");

module.exports = (core) => {
  const { state, log, alive, forkKeyChar, forkFocused, viewerFor, closeViewerIn, closePopout, BARE_MODS, holdKind, holdTakes, holdKey, holdPick, holdEscape,
    userInput, newChatBeside, userClosePane, focusedPane, paneHash, focusWhenShown, geometry, pdEnd, toggleSidebar } = core;
  const { quitForReal } = core.later;

  const KEY = { code: "KeyY", ctrl: true, shift: true, alt: false };
  function keyTarget() {
    const w = state.win;
    if (!state.panes.length || state.hidden) return w && !w.isDestroyed() ? w.webContents : null;
    const fp = focusedPane();
    if (fp && paneTakesKeys(fp)) return fp.view.webContents;
    const i = Math.max(0, state.panes.indexOf(fp));
    const near = state.panes.map((p, k) => ({ p, d: Math.abs(k - i) + (k > i ? 0.5 : 0) })).sort((a, b) => a.d - b.d);
    const ok = near.find((x) => x.p !== fp && paneTakesKeys(x.p));
    return ok ? ok.p.view.webContents : null;
  }
  function visibleFocus() {
    const t = keyTarget();
    try { if (alive(t)) t.focus(); } catch {}
  }
  function guardFocus() {
    state.focusGuardUntil = Date.now() + 3000;
    if (state.focusGuard) return;
    const tick = () => {
      state.focusGuard = null;
      let f = null;
      try { f = core.E.webContents.getFocusedWebContents(); } catch {}
      const held = (p) => alive(p.view.webContents) && p.view.webContents.id === f.id;
      const fp = state.panes.length ? focusedPane() : null;
      const loadingHeld = (p) => !p.ready && p !== fp && fp && fp.ready && held(p);
      const coverHeld = (p) => p.cover && alive(p.cover.webContents) && p.cover.webContents.id === f.id && !(p.ready && !p.newChatPending);
      if (f && (state.spares.some(held) || state.panes.some((p) => (p.newChatPending && held(p)) || loadingHeld(p) || coverHeld(p)))) visibleFocus();
      if (Date.now() < state.focusGuardUntil) state.focusGuard = setTimeout(tick, 100);
    };
    state.focusGuard = setTimeout(tick, 0);
  }
  function paneTakesKeys(p) {
    if (!p.ready || p.newChatPending) return false;
    try { if (p.view.getVisible && !p.view.getVisible()) return false; } catch {}
    return true;
  }
  const KEY_NAMES = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space" };
  function forwardKey(input, to) {
    if (input.type !== "keyDown" && input.type !== "keyUp") return false;
    if (!input.key || input.key === "Unidentified" || input.key === "Dead" || input.key === "Process") return false;
    const wc = to || keyTarget();
    if (!alive(wc)) return false;
    const modifiers = [];
    if (input.shift) modifiers.push("shift");
    if (input.control) modifiers.push("control");
    if (input.alt) modifiers.push("alt");
    if (input.meta) modifiers.push("meta");
    if (input.isAutoRepeat) modifiers.push("isAutoRepeat");
    const keyCode = KEY_NAMES[input.key] || input.key;
    try {
      wc.sendInputEvent({ type: input.type, keyCode, modifiers });
      const plain = !input.meta && input.control === input.alt;
      if (input.type === "keyDown" && plain && input.key.length === 1)
        wc.sendInputEvent({ type: "char", keyCode: input.key, modifiers });
      else if (input.type === "keyDown" && plain && input.key === "Enter")
        wc.sendInputEvent({ type: "char", keyCode: "\r", modifiers });
      return true;
    } catch { return false; }
  }
  const terminalPages = new WeakSet();
  function onKey(event, input, pane) {
    const rp = state.replay, sender = event && event.sender;
    if (state.replaying != null && sender && sender.id === state.replaying) {
      if (rp && rp.id === sender.id && input.type === "keyDown" && rp.keys.length) rp.keys.shift();
      return;
    }
    if (rp && input.type === "keyDown" && sender && sender.id === rp.id && rp.keys.length && Date.now() < rp.until && input.key === rp.keys[0]
        && input.key !== "Escape" && !/^F\d+$/.test(input.key) && (input.key === "Enter" || (input.control === input.alt && !input.meta))) { rp.keys.shift(); return; }
    const held = (input.type === "keyDown" || input.type === "keyUp") && holdTakes(pane), kind = held && holdKind(input);
    if (kind) {
      event.preventDefault();
      if (input.type === "keyDown") holdKey(input, kind, pane);
      return;
    }
    if (held && BARE_MODS.has(input.key)) return;
    if (state.hold && !held && pane && pane.popout && input.type === "keyDown" && holdKind(input)) holdPick("typing in another window", pane, true);
    if (input.type === "keyDown" && !input.isAutoRepeat) {
      const k = String(input.key || "");
      const mods = (input.control ? "Ctrl+" : "") + (input.alt ? "Alt+" : "") + (input.meta ? "Win+" : "");
      const typed = input.control === input.alt && !input.meta && [...k].length === 1;
      userInput(pane ? pane : "main", typed ? "a typed character" : /^[A-Z][A-Za-z0-9]+$/.test(k) ? `the key ${mods}${k}`
        : mods ? `the key ${mods}${/^(Key|Digit)[A-Z0-9]$/.test(input.code || "") ? input.code : "?"}` : "a key",
        Date.now(), !pane && (BARE_MODS.has(k) || k === "NumLock" || k === "ScrollLock" || (input.alt && k === "Tab")));
    }
    if (state.paneDrag && input.key === "Escape" && !state.hidden) {
      event.preventDefault();
      if (input.type === "keyDown") state.pdEscHeld = true;
      if (input.type === "keyDown" && !input.isAutoRepeat && state.paneDrag.phase === "drag") pdEnd(state.paneDrag, true, "Escape");
      return;
    }
    if (state.pdEscHeld && input.key === "Escape") {
      if (input.type === "keyDown" && !input.isAutoRepeat) state.pdEscHeld = false;
      else { event.preventDefault(); if (input.type === "keyUp") state.pdEscHeld = false; return; }
    }
    if (input.key === "Escape") {
      const v = viewerFor(pane);
      if (input.type === "keyDown" && !input.isAutoRepeat) state.vEscHeld = false;
      const vGrace = input.type === "keyDown" && state.vClosedBy === (pane || "main") && Date.now() - (state.vClosedAt || 0) < 400;
      if (v || state.vEscHeld || vGrace) {
        event.preventDefault();
        if (input.type === "keyDown") { if (v && !input.isAutoRepeat) { closeViewerIn(v); state.vClosedBy = pane || "main"; } state.vEscHeld = true; }
        else if (input.type === "keyUp") state.vEscHeld = false;
        return;
      }
      if (held) {
        event.preventDefault();
        if (input.type === "keyDown" && !input.isAutoRepeat) { state.vEscHeld = true; holdEscape(pane); if (!pane) visibleFocus(); }
        return;
      }
    }
    if (input.type === "keyDown" && input.code === "KeyQ" && input.control && !input.shift && !input.alt && !input.meta) {
      event.preventDefault();
      if (!input.isAutoRepeat) quitForReal();
      return;
    }
    if (input.code === "KeyF" && input.control && input.alt && !input.shift && !input.meta && isOn("forkKey") && forkKeyChar(input) && (input.type === "keyDown" || input.type === "keyUp")) {
      event.preventDefault();
      if (input.type === "keyDown" && !input.isAutoRepeat) { try { forkFocused(pane); } catch (e) { log(`fork (Ctrl+Alt+F): ${e && e.stack || e}`); } }
      return;
    }
    const fk = /^F([1-9])$/.exec(input.code || "");
    if (fk && !input.control && !input.alt && !input.shift && !input.meta && (input.type === "keyDown" || input.type === "keyUp")
        && !(pane && pane.popout) && !state.viewerFull && state.panes.length && !state.hidden && Number(fk[1]) <= geometry().shown && isOn("paneKeys")) {
      event.preventDefault();
      const target = state.panes[Number(fk[1]) - 1];
      if (input.type === "keyDown" && !input.isAutoRepeat && target) focusWhenShown(target);
      return;
    }
    if (pane && pane.spare) {
      event.preventDefault();
      if (input.type === "keyDown" && input.code === "KeyN" && input.control && !input.shift && !input.alt && !input.meta && isOn("newBeside")) { newChatBeside(event, input, null); visibleFocus(); return; }
      visibleFocus();
      const to = keyTarget();
      if (alive(to) && to !== pane.view.webContents) forwardKey(input, to);
      return;
    }
    if (pane && !pane.popout && state.panes.includes(pane) && !paneTakesKeys(pane)) {
      const chord = (code, shift) => input.code === code && input.control && !!input.shift === shift && !input.alt && !input.meta;
      const shortcut = (chord("KeyN", false) && isOn("newBeside")) || chord("KeyB", false) || (chord(KEY.code, KEY.shift) && isOn("closeKey"));
      if (!shortcut) {
        event.preventDefault();
        const to = keyTarget();
        if (alive(to) && to !== pane.view.webContents) { try { to.focus(); } catch {} forwardKey(input, to); }
        return;
      }
    }
    if (input.type !== "keyDown" || input.meta) return;
    if (input.code === "KeyN" && input.control && !input.shift && !input.alt && terminalPages.has(sender)) return;
    if (pane && pane.popout) {
      const ctl = (code, shift) => input.code === code && input.control && input.shift === shift && !input.alt;
      if (ctl(KEY.code, KEY.shift) && isOn("closeKey")) { event.preventDefault(); if (!input.isAutoRepeat) closePopout(pane.popout); return; }
      if (ctl("KeyB", false)) { event.preventDefault(); return; }
      if (ctl("KeyN", false) && isOn("newBeside")) {
        newChatBeside(event, input, null);
        if (state.newChatBusy && state.win && !state.win.isDestroyed()) { try { if (state.win.isMinimized()) state.win.restore(); state.win.show(); state.win.focus(); } catch {} }
      }
      return;
    }
    if (input.code === "KeyN" && input.control && !input.shift && !input.alt) return isOn("newBeside") ? newChatBeside(event, input, pane) : undefined;
    if (pane && input.code === "KeyB" && input.control && !input.shift && !input.alt) { event.preventDefault(); if (!input.isAutoRepeat) toggleSidebar(); return; }
    if (input.code !== KEY.code || input.control !== KEY.ctrl || input.shift !== KEY.shift || input.alt !== KEY.alt || !isOn("closeKey")) return;
    if (state.panes.length < 2 || state.hidden) return;
    event.preventDefault();
    if (input.isAutoRepeat) return;
    const shut = pane || focusedPane();
    log(`pane ${state.panes.indexOf(shut)} closed by the close-chat key: ${shut ? paneHash(shut) : "none"}`);
    userClosePane(shut);
  }

  return { keyTarget, visibleFocus, guardFocus, paneTakesKeys, forwardKey, terminalPages, onKey };
};
