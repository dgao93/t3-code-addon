
part("composer/notes", (use) => ({
  api, shared, tell, keep, later, formSelector, nativeStop, modeProps, editorMatch, element
}) => {
  const t3 = use("t3"), { CLEAR_SOON, CLEAR_NOW } = use("rules");
  const notesUsed = new Set();
  let notesModel = "", noticesGone = false;
  const NOTE_SEND = { clear: "catch me up", update: "update your readme" };
  function notice(form, id) {
    const items = t3.above(form, ({ memoizedProps: p }) => Array.isArray(p?.bannerItems) ? p.bannerItems : undefined, 400);
    if (items) return items.find(i => i?.id === id) ?? null;
    if (!noticesGone) { noticesGone = true; tell({ t: "notes-off", why: "T3's list of notices was not found" }); }
    return undefined;
  }
  const modelKey = (form) => { const p = modeProps(form); return JSON.stringify([p?.selectedProvider, p?.selectedModelSelection]); };
  function askNotes(kind) {
    const s = shared.sample;
    if (shared.disposed || shared.notesBusy || !s?.notes || s.notes.ready !== (kind === "clear")) return;
    if (modelKey(document.querySelector(formSelector)) !== notesModel) { paintNotes(s, true); if (!shared.notesKey.startsWith(kind + "|")) return; }
    const busy = shared.notesBusy = { kind, run: s.notes.run, route: shared.route, model: modelKey(document.querySelector(formSelector)) };
    tell({ t: "notes-send", kind, run: busy.run, route: shared.route });
    paintNotes(s, true);
    later(() => { if (shared.notesBusy === busy && !busy.sent) { shared.notesBusy = null; if (shared.sample) paintNotes(shared.sample, true); } }, 6000);
  }
  keep(() => { delete api.notesGo; });
  api.notesGo = async (ask) => {
    const busy = shared.notesBusy;
    if (shared.disposed || !busy || busy.sent || ask?.run !== busy.run || ask.kind !== busy.kind || ask.route !== busy.route) {
      if (ask?.ok && !notesUsed.has(ask.token)) tell({ t: "notes-result", kind: ask.kind, run: ask.run, route: ask.route, ok: false, why: "The chat changed on screen, so nothing was sent", tried: false, token: ask.token });
      return;
    }
    const messageId = crypto.randomUUID();
    const done = (ok, why) => {
      tell({ t: "notes-result", kind: busy.kind, run: busy.run, route: busy.route, ok, why, tried: !!busy.sent, token: ask.token, message: ok ? messageId : undefined });
      if (shared.notesBusy === busy && !ok) { shared.notesBusy = null; if (shared.sample) paintNotes(shared.sample, true); }
    };
    const form = document.querySelector(formSelector);
    if (!ask.ok) return done(false, ask.why || "This chat changed");
    if (!form || shared.route !== busy.route || editorMatch(form) !== true) return done(false, "This chat changed");
    const props = modeProps(form), ref = props?.routeThreadRef, send = t3.startTurn(form);
    if (!send || !ref || !props.selectedModelSelection) return done(false, "T3's send command was not found");
    if (form.querySelector(nativeStop) || props.isSendBusy || shared.sample?.running || shared.sample?.background) return done(false, "This chat is busy");
    if (form.querySelector("[data-pending-user-input-dismiss], [data-pending-user-input-toggle]")) return done(false, "This chat is asking you something");
    if (shared.sample?.notes?.run !== busy.run || shared.sample.notes.ready !== (busy.kind === "clear")) return done(false, "This chat changed");
    if (modelKey(form) !== busy.model) return done(false, "You changed the model, so send the next message yourself");
    const held = notice(form, "held-composer-send");
    if (held === undefined) return done(false, "T3's page has changed, so type it yourself");
    if (held) return done(false, "Your last message is still being sent");
    if (props.compatibleRuntimeMode && ask.mode && props.compatibleRuntimeMode !== ask.mode) return done(false, "You changed the permission mode, so send the next message yourself");
    const armed = busy.kind === "clear" ? notice(form, "fresh-session") : null;
    busy.sent = true;
    if (ask.token) notesUsed.add(ask.token);
    later(() => { if (shared.notesBusy === busy) { shared.notesBusy = null; if (shared.sample) paintNotes(shared.sample, true); } }, 75000);
    let out = null;
    try {
      out = await send({ environmentId: ref.environmentId, input: {
        threadId: ref.threadId, message: { messageId, role: "user", text: NOTE_SEND[busy.kind], attachments: [] },
        modelSelection: props.selectedModelSelection, runtimeMode: props.compatibleRuntimeMode ?? ask.mode, interactionMode: ask.interaction ?? "default",
        ...(busy.kind === "clear" ? { freshContext: true } : {}), createdAt: new Date().toISOString(), waitForSession: true } });
    } catch (error) { console.error("t3split notes", error); }
    if (out?._tag !== "Success") return done(false, "T3 did not confirm it. Look at the chat before trying again");
    try { armed?.onDismiss?.(); } catch {}
    done(true);
    if (shared.disposed) return;
    later(() => { if (shared.notesBusy === busy) { shared.notesBusy = null; if (shared.sample) paintNotes(shared.sample, true); } }, 15000);
  };
  const READ = { claudeAgent: "claude", codex: "codex", antigravity: "antigravity" };
  const pickedAi = (form) => { const p = modeProps(form), id = p?.selectedInstanceId ?? p?.selectedProvider, own = api.drivers?.[id]; return { id, driver: own?.[0] ?? p?.selectedProvider, name: own?.[1] ?? p?.selectedProvider }; };
  const pickedModel = (form) => { const ai = pickedAi(form); return READ[ai.driver] ?? (api.drivers?.[ai.id] ? "other" : "all"); };
  function paintNotes(snapshot, force) {
    if (!shared.meter?.isConnected) return;
    const info = snapshot.notes, form = shared.meter.parentElement;
    if (shared.notesBusy && (shared.notesBusy.route !== shared.route || (info && info.run !== shared.notesBusy.run) || (shared.notesBusy.sent && snapshot.running))) shared.notesBusy = null;
    const idle = info && !snapshot.running && !snapshot.background && form && !form.querySelector(nativeStop) &&
      !form.querySelector("[data-pending-user-input-dismiss], [data-pending-user-input-toggle]");
    const picked = form ? pickedModel(form) : "all";
    const used = Math.max(0, ...Object.entries(snapshot.context ?? {}).map(([id, c]) => c?.win && !c.last && (picked === "all" || picked === id) ? c.used / c.win : 0)), full = used >= CLEAR_SOON / 100, urgent = used >= CLEAR_NOW / 100;
    const kind = shared.notesBusy ? shared.notesBusy.kind : !idle ? null : info.ready ? "clear" : full ? "update" : null;
    const key = kind ? `${kind}|${!!shared.notesBusy}|${info?.run}|${info?.why}|${urgent}` : "";
    if (form) notesModel = modelKey(form);
    const grid = shared.meter.querySelector(".t3s-meter-grid");
    if (!grid || (!force && key === shared.notesKey && (!kind || shared.notes?.parentElement === grid))) return;
    const had = shared.notes?.contains(document.activeElement);
    shared.notes?.remove();
    shared.notes = null;
    shared.notesKey = key;
    shared.meter.toggleAttribute("data-notes", !!kind);
    if (!kind) return;
    shared.notes = element("span", "t3s-notes");
    if (kind === "clear") {
      const mark = element("span", "t3s-notes-mark", "\u2713");
      mark.title = "The last reply says that this chat's notes are saved";
      mark.append(element("span", "t3s-notes-word", " README saved"));
      shared.notes.append(mark);
    }
    const button = element("button", "t3s-notes-go", kind === "clear" ? (shared.notesBusy ? "Clearing\u2026" : "Clear") : (shared.notesBusy ? "Asking\u2026" : "Update README"));
    if (kind === "update" && !shared.notesBusy) button.replaceChildren("Update", element("span", "t3s-notes-word", " README"));
    button.type = "button";
    button.toggleAttribute("data-urgent", urgent);
    button.disabled = !!shared.notesBusy;
    button.title = kind === "clear" ? 'The last reply says that the notes are saved. Click to clear this chat and send "catch me up".' :
      `Click to send "update your readme".${info?.why ? ` The last reply said: ${info.why}` : ""}`;
    button.setAttribute("aria-label", kind === "clear" ? "README saved. Clear this chat and send catch me up" : "Ask this chat to update its README");
    button.addEventListener("pointerdown", e => e.preventDefault());
    button.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); if (e.detail < 2) askNotes(kind); });
    shared.notes.append(button);
    grid.append(shared.notes);
    if (had && !button.disabled) button.focus();
  }
  return { pickedModel, pickedAi, paintNotes };
});
