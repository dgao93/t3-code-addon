"use strict";

module.exports = (core) => {
  const { state, log, alive, call, toast, sleep, js, hashOf, isFullPage, sameChat, forkKeyChar, forkNotice, dropBoot } = core;
  const { draftAsked, paneTakesKeys, forwardKey, syncDim, holderOf, paneHash, focusedPane, focusHolder, focusWhenShown, dropLandBack } = core.later;
  const fs = require("fs"), paths = require("../paths.cjs");

  const COMPOSER = `document.querySelector('[data-chat-composer-form] [contenteditable="true"], [data-chat-composer-form] textarea')`;
  const COMPOSER_FOCUS = `(() => {
  const box = ${COMPOSER};
  if (!box) return false;
  box.focus();
  return document.activeElement === box;
})()`;
  const BOX_OFF = `(() => { const box = ${COMPOSER}, was = window.__t3sBox || (window.__t3sBox = {}); was.back = false; if (box && document.activeElement === box) { was.off = true; box.blur(); } })()`;
  const BOX_BACK = `(() => { const was = window.__t3sBox || {}, back = () => { if (was.back && was.off && document.activeElement === document.body) ${COMPOSER}?.focus(); if (was.back) was.back = was.off = false; }; was.back = true; if (document.hasFocus()) back(); else window.addEventListener("focus", back, { once: true }); })()`;
  const SIGN = `.box::after{content:"Keep typing. It goes in here once the chat opens. Escape gives the keyboard back.";position:absolute;left:16px;right:16px;top:16px;font:13px "Segoe UI",sans-serif;color:#9e9e9e;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}`;
  const TICK_MS = 500, LAND_MS = 8000;
  const BARE_MODS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"]);
  function holdKind(input) {
    const k = String(input.key || ""), code = String(input.code || "");
    if (code === "KeyF" && input.control && input.alt && !input.shift && !input.meta && forkKeyChar(input)) return null;
    if ((code === "KeyV" && input.control && !input.alt && !input.meta) || (k === "Insert" && input.shift && !input.control && !input.alt && !input.meta)) return "paste";
    if (k === "Enter" || k === "Backspace" || (input.control === input.alt && !input.meta && [...k].length === 1)) return "key";
    return !input.alt && !input.meta && (/^(Delete|Home|End|Arrow(Up|Down|Left|Right))$/.test(k) || (input.control && /^Key[AXZ]$/.test(code))) ? "key" : null;
  }
  function typedText(keys) {
    const text = [];
    let back = 0;
    for (const k of keys) {
      const plain = !k.paste && k.control === k.alt && !k.meta;
      if (plain && [...k.key].length === 1) { text.push(k.key); back++; }
      else if (plain && !k.alt && k.key === "Backspace") { if (back) { text.pop(); back--; } }
      else { back = 0; if (k.paste) text.push(k.text || ""); else if (k.key === "Enter") text.push("\n"); }
    }
    return text.join("");
  }
  const unread = (h) => h.keys.some((k) => k.paste && !k.text);
  const typed = (h) => !!typedText(h.keys) || unread(h);
  function holdTakes(pane) {
    const h = state.hold;
    if (!h) return false;
    if (pane && pane.popout) return h.from.has(pane.view.webContents);
    return !coveredNow() && !(state.sideField && !pane);
  }
  const coveredNow = () => !!(state.dialog || state.hidden || (!state.panes.length && state.win && isFullPage(hashOf(state.win.webContents))));
  const inSideBox = () => !!state.sideField && front(state.win) && state.win.webContents.isFocused();
  function holdKey(input, kind, pane) {
    const h = state.hold;
    if (input.key === "Enter" && !h.draining && (h.failed || !typed(h))) {
      if (!input.isAutoRepeat) {
        log(`Enter kept from the chat in view (${h.pick ? "the chat picked is not there yet" : h.failed ? "the new chat did not take the typing" : "a new chat is still opening"})`);
        forkNotice(h.failed ? `Nothing was sent. ${savedWords(h)} ${goOn(h)}`
          : "Nothing was sent. Your new chat is still opening. To send from this chat, click it first.", pane);
        h.told = Date.now();
      }
      if (!h.failed) return;
    }
    if (kind === "paste") { if (!input.isAutoRepeat) h.keys.push({ paste: true, key: "", text: heldPaste() }); }
    else h.keys.push({ key: input.key, code: input.code, shift: input.shift, control: input.control, alt: input.alt, meta: input.meta, isAutoRepeat: input.isAutoRepeat });
    if (!h.failed) { signOn(h); return; }
    keepTyping(h);
    if (Date.now() - h.told >= 4000) { h.told = Date.now(); forkNotice(`${savedWords(h)} ${goOn(h)}`.trim(), pane); }
  }
  let last = null;
  function holdStart(ask, what, from = null, kind = what) {
    hold({ ask, what, kind, draft: null, destination: null }, from);
  }
  function holdRefuse(ask, what, from, why, say) {
    const before = last;
    holdStart(ask, what, from);
    last = before;
    holdFail(why, say);
  }
  function holdJoin(kind, page) {
    if (!last || last.kind !== kind) return false;
    if (state.hold === last && !last.failed) { protect(last, page); boxOff(last); return true; }
    if (!coming(last)) return false;
    const { ask, what, draft, destination } = last;
    hold({ ask, what, kind, draft, destination }, page);
    return true;
  }
  function protect(h, page) { if (popoutOf(page)) { h.from.add(page); boxOff(h); } }
  function holdGuard(rec) { if (state.hold) for (const r of rec ? [rec] : state.popouts) protect(state.hold, r.pane.view.webContents); }
  function hold(request, page) {
    const from = new Set([...state.hold?.from || []].filter((wc) => !wc.isDestroyed()));
    holdEnd("a new request");
    request.ask.seq = state.userSeq || 0;
    state.newChatsAsked = (state.newChatsAsked || 0) + 1;
    const h = last = state.hold = { ...request, from, card: newCard(), at: Date.now(), off: new Set(), keys: [], timer: null, idle: 0, draining: false, failed: false, pick: null, told: 0 };
    protect(h, page);
    for (const r of state.popouts) if (r.win.isDestroyed() || r.win.isFocused()) protect(h, r.pane.view.webContents);
    dropLandBack();
    const tick = () => {
      if (state.hold !== h) return;
      h.timer = setTimeout(tick, TICK_MS);
      if (h.draining) return;
      if (h.pick && inSideBox()) return;
      if (h.pick) { const t = shows(h.pick); if (t?.pane) focusWhenShown(t.pane); else if (t) holdPick("the chat picked is there", h.pick); return; }
      boxOff(h);
      if (h.failed) return;
      follow(h); signOn(h); saveCards();
      if (coming(h) || away(h)) { h.idle = 0; return; }
      h.idle += TICK_MS;
      if (h.idle < LAND_MS) { holdLand(); return; }
      const t = !typed(h) && h.draft && shows(h.draft.hash), wc = t && pageOf(t), no = () => holdFail("the new chat did not take the keyboard");
      if (!t) no();
      else draftAsked(wc, h.draft.hash, h.draft.want, () => state.hold === h && !h.failed).then((is) => { if (state.hold !== h || h.failed) return; if (!is) no(); else if (fits(h, is) && !h.keys.length) done(h); });
    };
    h.timer = setTimeout(tick, TICK_MS);
    boxOff(h);
  }
  const away = (h) => coveredNow() || inSideBox() || !(front(state.win) || [...h.from].some((wc) => front(popoutOf(wc)?.win)));
  function holdLand() {
    const h = state.hold;
    if (!holdFresh() || !h.draft || away(h)) return;
    const t = holderOf(h.draft.hash);
    if (!t) { holdFail("the new chat is no longer open"); return; }
    if (t.pane) { focusWhenShown(t.pane); return; }
    focusHolder(t);
    holdInto(t.popout ? t.popout.pane : null);
  }
  const front = (win) => !!win && !win.isDestroyed() && win.isFocused();
  const mine = (h, p) => !!h.destination && h.destination.pane === p && h.destination.use === p.use;
  const coming = (h) => !!(state.newChatBusy || state.panes.some((p) => p.newChatPending || (mine(h, p) && !p.ready)));
  function follow(h) {
    if (h.failed) return;
    h.ask.seq = state.userSeq || 0;
    const p = h.destination?.pane;
    if (p?.focusAsk && mine(h, p)) { p.focusAsk.seq = h.ask.seq; p.focusAsk.until = Date.now() + 20000; }
  }
  function boxOff(h) {
    for (const wc of [state.win?.webContents, ...state.panes.map((p) => p.view.webContents), ...h.from]) if (alive(wc) && (h.failed || hashOf(wc) !== h.draft?.hash)) { h.off.add(wc); call(wc, BOX_OFF); }
  }
  function boxesOff() { if (state.hold) boxOff(state.hold); }
  function signOn(h) {
    const cover = h.destination?.pane.cover?.webContents;
    if (h.sign || !alive(cover) || cover.isLoading() || !typed(h)) return;
    h.sign = { cover, key: cover.insertCSS(SIGN) };
    h.sign.key.catch(() => {});
  }
  function signOff(h) {
    const sign = h.sign;
    h.sign = null;
    if (sign) sign.key.then((key) => { if (alive(sign.cover)) return sign.cover.removeInsertedCSS(key); }).catch(() => {});
  }
  const popoutOf = (wc) => (state.popouts || []).find((r) => !r.gone && r.pane.view.webContents === wc) || null;
  function holdDraft(hash, want, ask) { if (last?.ask === ask && /^#\/draft\//.test(hash)) last.draft = { hash, want }; }
  function newChatIn(p, ask) { if (last?.ask === ask) last.destination = p && { pane: p, use: p.use }; }
  function holdDrop(p, use, why) {
    const at = state.hold?.destination;
    if (at && at.pane === p && at.use === use) holdFail(why);
  }
  function holdFresh() { return !!state.hold && !state.hold.draining && !state.hold.failed && stillAsked(state.hold.ask); }
  function drawnPage(wc) {
    if (!alive(wc)) return false;
    if (state.win && wc === state.win.webContents) return !state.panes.length && !state.hidden;
    const p = state.panes.find((q) => q.view.webContents === wc);
    if (p) return paneTakesKeys(p);
    const pop = popoutOf(wc);
    return !!pop && paneTakesKeys(pop.pane);
  }

  function over(h, at = null) {
    clearTimeout(h.timer);
    signOff(h);
    state.hold = null;
    saveCards();
    for (const wc of h.off) if (wc !== at) call(wc, BOX_BACK);
  }
  function holdEnd(why, at = null) {
    const h = state.hold;
    if (!h) return;
    const kept = !h.failed && keepTyping(h);
    over(h, at);
    lapse(h);
    if (kept) { log(`typing held: ${h.keys.length} key(s) kept on a card (${why})`); toast(`Your typing went into no chat. ${savedWords(h)}`); }
  }
  const PICK = "Click a chat, or press Escape, to go on typing there.", goOn = (h) => h.pick ? "The chat you picked is still opening." : PICK;
  function holdFail(why, say) {
    const h = state.hold;
    if (!h || h.failed) return;
    stop(h);
    log(`typing held: ${h.keys.length} key(s) kept on a card, and typing goes to no chat until one is picked (${why})`);
    tell(say || (typed(h) ? `The new chat did not take ${h.put ? "all of your typing" : "your typing"}` : "The new chat did not open"));
  }
  function stop(h) {
    h.failed = true;
    h.draining = false;
    signOff(h);
    lapse(h);
    boxOff(h);
    keepTyping(h);
  }
  function tell(text) {
    const h = state.hold;
    if (!h?.failed) { toast(text); return; }
    h.told = Date.now();
    const asked = [...h.from].map(popoutOf).find((r) => r?.win.isFocused());
    forkNotice([text.replace(/\.$/, "") + ".", typed(h) && !h.sent && "Nothing was sent.", savedWords(h), goOn(h)].filter(Boolean).join(" "), asked?.pane);
  }
  function lapse(h) {
    h.ask.seq = -1;
    const p = h.destination?.pane;
    if (p && mine(h, p)) { p.focusAsk = null; p.focusFrom = undefined; }
  }
  const pageOf = (t) => t.main ? state.win.webContents : (t.pane || t.popout.pane).view.webContents;
  function shows(hash) {
    const t = state.win && holderOf(hash), wc = t ? pageOf(t) : null;
    return wc && drawnPage(wc) && sameChat(hashOf(wc), hash) && front(t.popout ? t.popout.win : state.win) ? t : null;
  }
  function holdPick(why, at, click = false) {
    const pane = typeof at === "string" ? null : at;
    if (pane && last && mine(last, pane) && (pane.newChatPending || (!pane.ready && !pane.crashes?.length && (!last.draft || sameChat(paneHash(pane), last.draft.hash)))) && holdJoin(last.kind)) return;
    const h = state.hold;
    if (!h || !at || pane?.newChatPending) return;
    const hash = pane ? paneHash(pane) : at;
    if (!h.failed && ((h.draft && sameChat(hash, h.draft.hash)) || (pane && mine(h, pane)))) return;
    if (click || shows(hash)) { holdEnd(why, click ? pane ? pane.view.webContents : state.win.webContents : null); return; }
    h.pick = hash;
    if (!h.failed) { stop(h); if (typed(h)) tell("Your typing went into no chat"); }
  }

  function holdEscape(pane) {
    const at = pane?.popout ? pane : state.panes.length ? focusedPane() : hashOf(state.win.webContents);
    if (typeof at === "string" || paneTakesKeys(at)) holdEnd("Escape"); else holdPick("Escape", at);
  }

  const savedWords = (h) => [typedText(h.keys).trim() && `${h.put ? "The rest" : "It"} is saved at the top of the sidebar.`, unread(h) && "Paste the file or image again."].filter(Boolean).join(" ");
  function newCard() { let n = Date.now(); while (state.closedDrafts.has(`typed-${n}`)) n++; return `typed-${n}`; }
  const cardText = (h) => typedText(h.keys).replace(/^\n+|\n+$/g, "");
  function keepTyping(h) {
    const text = cardText(h);
    if (text.trim()) state.closedDrafts.set(h.card, { text, at: h.at }); else state.closedDrafts.delete(h.card);
    saveCards();
    syncDim();
    return !!text.trim() || unread(h);
  }
  let onFile = "[]", again = null;
  function saveCards() {
    const list = [...state.closedDrafts].filter(([, c]) => c.text).map(([id, { text, at }]) => ({ id, text, at })), h = state.hold, tmp = paths.HELD_TYPING + ".tmp";
    if (h && !h.failed && !state.closedDrafts.has(h.card) && cardText(h).trim()) list.push({ id: h.card, text: cardText(h), at: h.at });
    const body = JSON.stringify(list);
    clearTimeout(again);
    if (body === onFile) return true;
    onFile = null;
    try { fs.writeFileSync(tmp, body); fs.renameSync(tmp, paths.HELD_TYPING); onFile = body; return true; } catch (e) { log(`held typing is not in its file yet: ${e && e.message || e}`); }
    if (!core.disposed) again = setTimeout(saveCards, TICK_MS);
    return false;
  }
  function saveCardsNow() {
    for (let n = 0; !saveCards(); n++) {
      if (n >= 10) { log("PROBLEM: held typing could not be put in its file; the next start reads the copy beside it"); return; }
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } catch {}
    }
  }
  function readCards() {
    let broken = false;
    for (const name of [paths.HELD_TYPING + ".tmp", paths.HELD_TYPING]) {
      let body, list;
      try { body = fs.readFileSync(name, "utf8"); list = JSON.parse(body); if (!Array.isArray(list)) throw Error("not a list"); } catch (e) { if (e.code !== "ENOENT") log(`PROBLEM: held typing of before could not be read from ${name}: ${e && e.message || e}`); broken ||= e.code !== "ENOENT"; continue; }
      for (const c of list) if (c && /^typed-[\w-]+$/.test(c.id) && typeof c.text === "string" && Number.isFinite(c.at)) state.closedDrafts.set(c.id, { text: c.text, at: c.at });
      onFile = name === paths.HELD_TYPING && !broken ? body : null;
      saveCards();
      return;
    }
  }
  function cardPicked(id) {
    const card = state.closedDrafts.get(id);
    if (!card || !card.text) return;
    try { core.E.clipboard.writeText(card.text); } catch { toast("Could not copy that text. It is still in the sidebar."); return; }
    state.closedDrafts.delete(id);
    const h = state.hold;
    if (h?.card === id) { h.keys = []; h.card = newCard(); }
    saveCards();
    syncDim();
    toast("Copied. Paste it where you want it.");
  }

  function heldPaste() {
    try {
      const formats = core.E.clipboard.availableFormats();
      if (formats.some(f => /^(image\/|text\/uri-list|FileName|application\/x-moz-file)/i.test(f))) return null;
      const text = core.E.clipboard.readText();
      return text && text.length <= 4 * 1024 * 1024 ? text : null;
    } catch { return null; }
  }
  async function replayKeys(wc, h) {
    const route = hashOf(wc), settle = () => js(wc, "0").then(() => sleep(20));
    const valid = () => state.hold === h && !h.failed && alive(wc) && drawnPage(wc) && wc.isFocused() && hashOf(wc) === route && !state.dialog;
    h.draining = true;
    for (let left = h.keys.length + 1000; h.keys.length; left--) {
      if (!left || !valid()) return holdFail(left ? "the new chat changed or lost the keyboard" : "keys kept coming back");
      const k = h.keys[0];
      let went = false;
      const isIn = () => { if (h.keys[0] !== k) return; h.keys.shift(); h.put = true; if ((state.hold !== h || h.failed) && state.closedDrafts.has(h.card)) keepTyping(h); };
      if (k.paste || (k.key.length > 1 && [...k.key].length === 1)) {
        await settle();
        if (valid() && !(k.paste && !k.text)) try { await wc.insertText(k.paste ? k.text : k.key); went = true; isIn(); } catch {}
        if (went) await settle();
      } else {
        const r = state.replay && state.replay.id === wc.id ? state.replay : (state.replay = { id: wc.id, keys: [] });
        r.keys.push(k.key);
        r.until = Date.now() + 2000;
        state.replaying = wc.id;
        try { went = forwardKey({ ...k, type: "keyDown" }, wc); forwardKey({ ...k, type: "keyUp" }, wc); } finally { state.replaying = null; }
      }
      if (state.hold !== h || h.failed) return;
      if (!went) return holdFail("a key did not go in");
      isIn();
      if (k.key === "Enter") h.sent = true;
    }
    done(h);
  }
  function fits(h, is) {
    if (is !== "asked" && (is !== "blank" || h.keys.length)) {
      holdFail(`T3 opened a chat that is not the new one asked for: ${is}`, is === "used" ? "T3 gave no empty chat, only one with text in it" : undefined);
      return false;
    }
    return true;
  }
  function done(h) { over(h); last = null; }
  function landKeys(p) {
    if (state.hold?.pick) holdPick("the chat picked is there", p);
    const wc = p.view.webContents;
    try { wc.focus(); } catch {}
    holdInto(p);
  }
  function holdInto(p) {
    const wc = p ? p.view.webContents : state.win.webContents, h = state.hold, route = hashOf(wc);
    if (!h) { call(wc, COMPOSER_FOCUS); return; }
    if (!holdFresh() || h.draft?.hash !== route) return;
    const use = p && p.use, cursor = () => js(wc, `Date.now() < ${Date.now() + 1500} && location.hash === ${JSON.stringify(route)} && ${COMPOSER_FOCUS}`, 1500);
    const live = () => state.hold === h && !h.draining && !h.failed;
    const ready = () => (!p || (p.use === use && (p.popout ? !p.popout.gone : state.focused === p))) && holdFresh() && drawnPage(wc) &&
      wc.isFocused() && hashOf(wc) === route && !state.dialog && ((p && p.popout) || !state.hidden);
    js(wc, "0", 1500).then(async () => {
      const is = live() && ready() ? await draftAsked(wc, route, h.draft.want, () => live() && ready()) : null;
      if (!live() || (is && ready() && !fits(h, is))) return;
      const ok = is && ready() && await cursor();
      if (!live()) return;
      if (ok !== true || !ready()) { if (typed(h)) holdFail("not confirmed as the chat asked for"); return; }
      if (!fits(h, is)) return;
      if (!h.keys.length) { done(h); return; }
      log(`typing held while a new chat opened: ${h.keys.length} key(s) put into the new chat`);
      await replayKeys(wc, h);
    }).catch((e) => { log(`typing held: putting it in failed: ${e && e.message || e}`); if (state.hold === h) holdFail("an error"); });
  }
  function askNow() { return { focused: state.focused, seq: state.userSeq || 0 }; }
  function stillAsked(ask) { return !!ask && ask.seq === (state.userSeq || 0); }
  function canFocus(ask, what) {
    if (stillAsked(ask)) return true;
    const n = (state.userSeq || 0) - ((ask && ask.seq) || 0), li = state.lastInput;
    const last = li ? `; the last: ${li.what}, ${li.where}, ${Date.now() - li.at} ms ago` : "";
    log(`${what}: focus not moved, a key or click came after the request (${n} since${last})`);
    return false;
  }
  function userInput(from, what = "a click", at = Date.now(), passive = false) {
    if (from === "main" && !state.mainFullPage && hashOf(state.win?.webContents) !== "#/") {
      state.archiveReturn = null;
      state.returnDraftUntil = 0;
      if (state.ignoredSettingsDraft === state.ignoredArchiveDraft) state.ignoredArchiveDraft = null;
      state.ignoredSettingsDraft = null;
    }
    if (from && typeof from === "object") {
      from.archiveInputAt = Math.max(from.archiveInputAt || 0, Number.isFinite(at) && at <= Date.now() ? at : Date.now());
      if (from.archiveCheck && at >= from.archiveCheck.at) {
        log(from.archiveCheck.original ? "archive: duplicate draft kept after input" : "archive: kept pane after user input");
        from.archiveCheck = null;
      }
    }
    if (from?.boot) dropBoot(from);
    const passiveOnly = passive && (state.userSeq || 0) === (state.passiveStartupSeq || 0);
    state.userSeq = (state.userSeq || 0) + 1;
    if (passiveOnly) state.passiveStartupSeq = state.userSeq;
    const where = from === "main" ? "T3's own page" : from === "cover" ? "a loading pane" : from && from.popout ? "a chat window"
      : from && from.spare ? "a hidden spare" : from && state.panes.includes(from) ? `pane ${state.panes.indexOf(from)}` : "another page";
    state.lastInput = { what, where, at: Date.now(), from, ...(passive && { passive: true }) };
    if (state.hold) follow(state.hold);
  }

  return { BARE_MODS, holdKind, inSideBox, boxesOff, holdTakes, holdKey, holdStart, holdRefuse, holdJoin, holdGuard, popoutOf, holdDraft, holdDrop, newChatIn, holdFresh, drawnPage, holdEnd, holdEscape, holdFail, holdLand, holdPick, tell,
    readCards, saveCardsNow, cardPicked, landKeys, holdInto, askNow, stillAsked, canFocus, userInput };
};
