
part("sidebar/moves", (use) => (S) => {
  const { queue, localOf, localId, shelved, isHome, pageLog, folderBtn, folderList, pause, t3Rows, toast, gidOf,
    parentOf, sidebarOwn, recordOfKey, recordOf, isShelved, rowTime, ROW_ORDER, rowOrder, folderIds, partition,
    rowBlocks, sortedFolder, saveFor, nameOf, homeBoxes, later, dropTimer } = S;

  const moved = new Map();
  const spanY = (els) => { let top = Infinity, bottom = -Infinity; for (const el of els) for (const r of el.getClientRects()) { if (r.top < top) top = r.top; if (r.bottom > bottom) bottom = r.bottom; } return top < bottom ? { top, bottom } : null; };
  function familyIn(g, rootId) {
    const rows = t3Rows(), mem = S.home.filter((h) => h.group === g && !isShelved(h, rows));
    if (!mem.some((h) => h.id === rootId)) return [];
    const out = [rootId], seen = new Set(out);
    for (let i = 0; i < out.length && out.length < 500; i++) for (const h of mem) if (h.parent === out[i] && !seen.has(h.id)) { seen.add(h.id); out.push(h.id); }
    return out.map((id) => mem.find((h) => h.id === id)).filter((h) => h && h.env).map((h) => ({ env: h.env, id: h.id }));
  }
  function familyInFolder(secKeyNow, rootKey) {
    const sec = partition(sortedFolder()).secs.find((x) => x.key === secKeyNow); if (!sec) return [];
    const lis = sec.els.filter((li) => li.hasAttribute("data-thread-item") && !isHome(li) && !li.hasAttribute("data-t3f-run") && !shelved(li));
    const byTid = new Map(lis.map((li) => [localId(li), li])), root = localOf(rootKey);
    if (!byTid.has(root)) return [];
    const out = [root], seen = new Set(out);
    for (let i = 0; i < out.length && out.length < 500; i++) for (const t of byTid.keys()) if (S.forks[t] === out[i] && !seen.has(t)) { seen.add(t); out.push(t); }
    return out.map((t) => { const k = byTid.get(t).getAttribute("data-thread-item") || "", i = k.indexOf(":"); return i > 0 ? { env: k.slice(0, i), id: k.slice(i + 1) } : null; }).filter(Boolean);
  }
  function groupFromRows(els) {
    for (const li of els) {
      const r = li.hasAttribute("data-thread-item") ? recordOfKey(li.getAttribute("data-thread-item")) : null;
      if (r && r.group && typeof r.group.id === "string" && typeof r.group.name === "string") return r.group;
    }
    return null;
  }
  function sectionAt(ev, src, measure = spanY) {
    const ul = folderList(); if (!ul) return null;
    const side = ul.getBoundingClientRect();
    if (ev.clientX < side.left || ev.clientX > side.right) return null;
    const y = ev.clientY;
    for (const [g, box] of homeBoxes) {
      const r = measure([box]); if (!r || y < r.top || y >= r.bottom) continue;
      return "home:" + g === src.key ? null : { kind: "home", g, label: nameOf(g), el: box.querySelector(".t3f-hh") };
    }
    for (const sec of partition(sortedFolder()).secs) {
      if (!sec.key.startsWith("folder:")) continue;
      const r = measure(sec.els); if (!r || y < r.top || y >= r.bottom) continue;
      if (sec.key === src.key) return null;
      if (src.from !== "home" && src.from !== "settled") return { kind: "none" };
      const gb = rowBlocks(sec).blocks.find((b) => { if (!b.group) return false; const s = measure(b.els); return !!s && y >= s.top && y < s.bottom; });
      const grp = gb && groupFromRows(gb.els);
      if (src.from === "settled") {
        if (sec.els.some(el => { const b = el.classList.contains("t3ph") && measure([el]); return b && y >= b.top && y < b.bottom; })) return null;
        if (gb && !grp) return null;
        if (!gb) {
          const button = folderBtn(sec.els[0]);
          if (!button || !folderIds(button, src.env).includes(src.project)) return null;
          const active = measure([button, ...sec.els.filter(el => el.hasAttribute("data-thread-item") && !shelved(el))]);
          if (!active || y < active.top || y >= active.bottom) return null;
          return { kind: "folder", key: sec.key, el: button, label: button.querySelector("span.truncate")?.textContent || "the project" };
        }
      }
      if (grp) return { kind: "group", group: grp, label: grp.name, el: gb.els[0] };
      const fb = folderBtn(sec.els[0]);
      return { kind: "folder", label: ((fb && fb.querySelector("span.truncate")) || {}).textContent || "a project folder", el: sec.els[0] };
    }
    return null;
  }
  function placeIn(g, id, y) {
    const box = homeBoxes.get(g); if (!box) return;
    const full = (Array.isArray(box._tops) ? box._tops : []).filter((k) => k !== id);
    const drawn = [...box.querySelectorAll(".t3f-hr:not([data-d])")].filter((r) => r.getClientRects().length);
    let i = -1;
    for (const r of drawn) { const b = r.getBoundingClientRect(); if (y < b.top + b.height / 2) { i = full.indexOf(r.getAttribute("data-id")); break; } }
    if (i < 0) { const j = drawn.length ? full.indexOf(drawn[drawn.length - 1].getAttribute("data-id")) : -1; i = j >= 0 ? j + 1 : full.length; }
    full.splice(i, 0, id);
    saveFor(rowOrder, g, full); try { localStorage.setItem(ROW_ORDER, JSON.stringify(rowOrder)); } catch {}
  }
  function withMoves(list) {
    if (!moved.size) return list;
    const now = Date.now(), byId = new Map(list.map((h) => [h.id, h]));
    for (const [id, m] of [...moved]) { const h = byId.get(id); if ((now > m.until && !m.wait) || (m.done &&(m.g === null ? !h : !!h && h.group === m.g))) moved.delete(id); }
    if (!moved.size) return list;
    const out = [];
    for (const h of list) { const m = moved.get(h.id); if (!m) out.push(h); else if (m.g !== null) out.push(Object.assign({}, h, { group: m.g, gobj: m.gobj })); }
    for (const [id, m] of moved) if (m.g !== null && !byId.has(id) && m.entry) out.push(m.entry);
    return out;
  }
  function setHome(list) { S.home = withMoves(list); S.homeIds = new Set(S.home.map((x) => x.id)); S.homeSig = ""; }
  let opSeq = 0, moveQueue = Promise.resolve();
  const unanswered = new Map();
  const GIVE_UP = 120000;
  const knownGid = (id, rec) => { const m = moved.get(id); return m && !m.done ? (m.gobj ? m.gobj.id : null) : gidOf(rec); };
  const sectionGroup = (env, g) => {
    const found = new Map(S.home.filter((h) => h.env === env && h.group === g && h.gobj?.id).map((h) => [h.gobj.id, h.gobj]));
    return found.size === 1 ? [...found.values()][0] : null;
  };
  const refuse = (why, note) => { pageLog(`drag: ${why}; nothing moved`); toast(note || "Could not move the chat. Use Move to group in its right-click menu."); };
  function moveChats(refs, tgt, y, dry, srcGid) {
    S.ownAt = 0;
    const own = sidebarOwn(), fn = own.setGroup;
    if (!fn) return dry ? [] : refuse("T3's own Move to group was not found");
    const recOf = (r) => recordOf(r.env, r.id);
    const root = refs[0] ? recOf(refs[0]) : null;
    if (!root || root.id !== refs[0].id) return dry ? [] : refuse("T3's record of the chat was not found");
    if (root.archivedAt != null || root.deletedAt != null || (srcGid !== undefined && knownGid(root.id, root) !== srcGid)) return dry ? [] : refuse(`${String(root.title || "").slice(0, 60)} changed during the drag`, "The chat changed while it was dragged, so it was not moved. Try again.");
    const srcNow = knownGid(root.id, root), keep = [root], ids = new Set([root.id]);
    for (const ref of refs.slice(1)) { const r = recOf(ref); if (r && r.archivedAt == null && r.deletedAt == null && ids.has(parentOf(r)) && knownGid(r.id, r) === srcNow) { keep.push(r); ids.add(r.id); } }
    let grp = null;
    if (tgt.kind === "home") {
      grp = sectionGroup(root.environmentId, tgt.g);
      if (!grp) return dry ? [] : refuse(`the group of ${tgt.g} was not found`);
    } else if (tgt.kind === "group") grp = tgt.group;
    const gid = grp ? grp.id : null;
    const todo = keep.filter((r) => knownGid(r.id, r) !== gid);
    if (dry) return todo.map((r) => `${String(r.title || "").slice(0, 30)}: ${r.group ? r.group.name : "no group"} -> ${grp ? `${grp.name} (${grp.id.slice(0, 8)})` : "no group"}`);
    const family = keep.map((x) => ({ env: x.environmentId, id: x.id }));
    if (refs.length > keep.length) pageLog(`drag: ${refs.length - keep.length} fork(s) changed since the drag began and stay where they are`);
    if (!todo.length) return;
    const g = tgt.kind === "home" ? tgt.g : null;
    pageLog(`drag: ${todo.length} chat(s) moved ${grp ? `to group ${grp.name}` : `out of their group (dropped on ${tgt.label})`}, through T3's own Move to group: ${root.id}`);
    if (g !== null) placeIn(g, root.id, y);
    const until = Date.now() + 15000, op = ++opSeq;
    for (const r of todo) {
      const entry = g !== null ? { id: r.id, title: r.title || "", group: g, parent: S.forks[r.id] || null, busy: false, at: rowTime(r), route: `#/${r.environmentId}/${encodeURIComponent(r.id)}`, env: r.environmentId, gobj: grp, proj: null, settled: r.settledOverride === "settled", snoozedUntil: typeof r.snoozedUntil === "string" ? r.snoozedUntil : null } : null;
      const prior = moved.get(r.id), waiting = unanswered.get(r.id), from = [gidOf(r)];
      if (prior) from.push(prior.gobj ? prior.gobj.id : null);
      if (waiting) from.push(waiting.gid);
      moved.set(r.id, { g, gobj: grp, until, entry, op, done: false, from, wait: "queued" });
    }
    setHome(S.rawHome); queue();
    console.debug("__t3f-refresh");
    const list = todo.map((r) => ({ env: r.environmentId, id: r.id }));
    moveQueue = moveQueue.then(() => sendMove(op, list, grp, family)).catch((err) => pageLog(`drag: move failed: ${err && err.message || err}`));
  }
  async function sendMove(op, list, grp, family) {
    if (S.stopped) return;
    const gid = grp ? grp.id : null, mineNow = () => list.filter((x) => { const m = moved.get(x.id); return m && m.op === op; });
    const back = (l, why) => { let n = 0; for (const x of l) { const m = moved.get(x.id); if (m && m.op === op) { moved.delete(x.id); n++; } } if (n) { pageLog(`drag: ${n} chat(s) put back: ${why}`); setHome(S.rawHome); queue(); } };
    const confirm = chats => {
      for (const chat of chats) {
        const move = moved.get(chat.id);
        if (move && move.op === op) {
          move.done = true;
          move.wait = null;
          move.until = Date.now() + 15000;
        }
      }
      setHome(S.rawHome);
      queue();
      console.debug("__t3f-refresh");
    };
    const hold = (chats) => { const token = {}; for (const chat of chats) { const move = moved.get(chat.id); if (move && move.op === op) move.wait = token; } return token; };
    const mine = mineNow();
    if (!mine.length) return;
    const earlier = [...new Set(mine.map(chat => unanswered.get(chat.id)).filter(Boolean))];
    if (earlier.length) {
      const token = hold(mine);
      toast("Waiting for the earlier move of this chat. Other chats can still move.");
      Promise.all(earlier.map(waiting => waiting.settled)).then(results => {
        if (S.stopped) return;
        if (results.some(result => result.expired)) {
          back(mine, "the earlier move was never confirmed");
          if (mine.some(chat => !moved.has(chat.id))) toast("T3 never answered an earlier move. Check the group before trying again.");
          return;
        }
        const current = mineNow().filter(chat => moved.get(chat.id).wait === token);
        if (current.length) moveQueue = moveQueue.then(() => sendMove(op, current, grp, family)).catch(error => pageLog("drag: " + error));
      });
      return;
    }
    for (const chat of mine) {
      const move = moved.get(chat.id);
      move.until = Date.now() + 15000;
      move.wait = null;
    }
    S.ownAt = 0;
    const own = sidebarOwn(), fn = own.setGroup;
    if (!fn) { back(mine, "T3's own Move to group was not found"); toast("Could not move the chat. Use Move to group in its right-click menu."); return; }
    const owned = new Set(mine.map((chat) => chat.id)), going = new Map();
    const comes = (chat) => {
      const record = recordOf(chat.env, chat.id);
      if (!record || record.deletedAt || record.archivedAt) return null;
      const from = owned.has(chat.id) && moved.get(chat.id).from;
      return gidOf(record) === gid || (from && from.includes(gidOf(record))) ? record : null;
    };
    for (const chat of family) { const record = comes(chat); if (record && (chat === family[0] || going.has(parentOf(record)))) going.set(chat.id, record); }
    if (!going.has(family[0].id)) {
      const root = recordOf(family[0].env, family[0].id), here = root && !root.deletedAt && !root.archivedAt;
      back(mine, here ? "moved elsewhere since the drop" : "the chat's record is not available");
      toast(here ? "The chat was moved elsewhere meanwhile, so this move was not sent." : "The chat list changed. Check the group before trying again.");
      return;
    }
    const left = mine.filter((chat) => !going.has(chat.id));
    if (left.length) { back(left, "a fork changed since the drop"); toast(`${left.length === 1 ? "1 fork" : left.length + " forks"} of this chat changed meanwhile and did not move with it.`); }
    const todo = mine.filter((chat) => going.has(chat.id) && gidOf(going.get(chat.id)) !== gid).map((chat) => going.get(chat.id));
    if (!todo.length) { confirm(mine); return; }
    const sent = todo.map((r) => ({ env: r.environmentId, id: r.id }));
    const landed = async () => {
      let notYet = sent;
      for (let tries = 0; tries < 34 && !S.stopped && notYet.length; tries++) {
        await pause(150);
        S.ownAt = 0;
        notYet = sent.filter((chat) => { const record = recordOf(chat.env, chat.id); return !record || gidOf(record) !== gid; });
      }
      return notYet;
    };
    const call = Promise.resolve().then(() => fn(todo.map((record) => ({ thread: record, group: grp }))));
    const response = call.then(() => { S.ownAt = 0; return landed().then((notYet) => ({ ok: true, notYet })); }).catch(err => ({ ok: false, err }));
    let expiry;
    const deadline = new Promise(resolve => { expiry = later(() => resolve({ ok: false, expired: true }), GIVE_UP); });
    const settled = Promise.race([response, deadline]).finally(() => dropTimer(expiry));
    const pending = { gid, settled };
    for (const chat of sent) unanswered.set(chat.id, pending);
    settled.then(() => { for (const chat of sent) if (unanswered.get(chat.id) === pending) unanswered.delete(chat.id); });
    const finish = (out) => {
      if (S.stopped) return;
      if (!out.ok) { back(mine, out.expired ? "no response after two minutes" : `failed: ${out.err?.message || out.err}`); return; }
      const failed = new Set(out.notYet.map((chat) => chat.id));
      confirm(mine.filter((chat) => !failed.has(chat.id)));
      if (failed.size) back(mine.filter((chat) => failed.has(chat.id)), "T3 did not move them");
    };
    const first = await Promise.race([call.then(() => "ok", () => "failed"), pause(10000).then(() => "late")]);
    if (S.stopped) return;
    if (first === "late") {
      const held = mineNow();
      hold(held);
      pageLog(`drag: T3's Move to group has not answered in 10 s; ${held.length} chat(s) kept where dropped, not confirmed`);
      if (held.length) toast("T3 has not confirmed the move yet. The chat shows where you dropped it until T3 answers.");
      settled.then((out) => {
        if (S.stopped) return;
        if (mineNow().length && (!out.ok || out.notYet.length)) toast(out.expired ? "T3 never confirmed the move. The chat is shown where T3 has it." : "T3 did not move the chat. It is shown where T3 has it.");
        finish(out);
      });
      return;
    }
    finish(await settled);
  }
  function dropPlan(id, x, y) {
    const h = S.home.find((z) => z.id === id), li = !h ? t3Rows().get(id) : null;
    const d = li && S.draggableRow(li);
    if (!h && !d) return "not draggable";
    const t = sectionAt({ clientX: x, clientY: y }, h ? { key: "home:" + h.group, from: "home" } : { key: d.sec.key, from: "folder" });
    const own = sidebarOwn(), key = h ? `${h.env}:${h.id}` : li.getAttribute("data-thread-item");
    const refs = h ? familyIn(h.group, h.id) : familyInFolder(d.sec.key, key);
    const call = t && t.kind !== "none" ? moveChats(refs, t, y, true) : null;
    return t ? { kind: t.kind, to: t.kind === "home" ? t.g : t.label || null, mark: t.el ? (t.el.textContent || "").trim().slice(0, 40) : null, moveFn: !!own.setGroup, record: !!recordOfKey(key), call } : "reorder in its own section";
  }

  return { moved, spanY, familyIn, familyInFolder, sectionAt, placeIn, setHome, unanswered, knownGid, sectionGroup,
    moveChats, dropPlan };
});
