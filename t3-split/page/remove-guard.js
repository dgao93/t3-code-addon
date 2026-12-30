
part("remove-guard", (use) => function mountRemoveGuard(api, undo) {
  const { send, scope } = use("kernel"), { keep, listen, every, watch } = scope(undo), t3 = use("t3");

  const countBlock = (r) => {
    const box = document.createElement("div");
    box.className = "t3s-rmc";
    box.setAttribute("role", "status");
    const line = (cls, text) => { const n = document.createElement("div"); n.className = cls; n.textContent = text; box.appendChild(n); return n; };
    if (!r) { box.classList.add("t3s-rmc-wait"); line("t3s-rmc-h", "Counting the chats this deletes…"); return box; }
    if (!r.ok) { box.classList.add("t3s-rmc-err"); line("t3s-rmc-h", "Could not count chats. Check before removing."); return box; }
    const n = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
    const h = line("t3s-rmc-h", "");
    if (!r.total) h.textContent = "Deletes no chats.";
    else {
      const b = document.createElement("b");
      b.textContent = n(r.total, "chat");
      h.append("Deletes ", b, `: ${r.active} unarchived, ${r.archived} archived.`);
    }
    if (r.recent && r.recent.length) {
      line("t3s-rmc-s", r.helpers ? "Unarchived chats, newest first, helpers last" : "Unarchived chats, newest first");
      const ul = document.createElement("ul");
      for (const c of r.recent) {
        const li = document.createElement("li");
        li.textContent = c.title || "Untitled";
        for (const [on, word] of [[c.pinned, "pinned"], [c.helper, "helper"]]) {
          if (!on) continue;
          const t = document.createElement("span");
          t.className = "t3s-rmc-tag";
          t.textContent = word;
          li.appendChild(t);
        }
        ul.appendChild(li);
      }
      box.appendChild(ul);
      if (r.active > r.recent.length) line("t3s-rmc-s", `and ${n(r.active - r.recent.length, "more unarchived chat")}.`);
    }
    if (r.helpers) line("t3s-rmc-s", `${n(r.helpers, "unarchived chat")} ${r.helpers === 1 ? "is a helper" : "are helpers"} started by another chat.`);
    return box;
  };

  const RM_TITLE = /^Remove (?:project|checkout) "([\s\S]*)"(?: and delete its \d+ threads?)?\?$/;
  const RM_BTN = /^Remove (project|all entries|checkout|this project everywhere)$/;
  const rms = new Map();
  keep(() => { for (const s of rms.values()) { clearTimeout(s.timer); clearTimeout(s.unlockTimer); } rms.clear(); });
  let rmClickAt = 0, rmClickBtn = null;
  const rmOf = (d) => { for (const s of rms.values()) if (s.d === d) return s; return null; };
  const lockRm = (s) => { s.confirm.disabled = true; s.confirm.setAttribute("data-t3s-rm-lock", s.wasDisabled ? "off" : ""); };
  const unlockRm = (s) => {
    if (!s.confirm.hasAttribute("data-t3s-rm-lock")) return;
    s.confirm.removeAttribute("data-t3s-rm-lock");
    s.confirm.disabled = s.wasDisabled;
  };
  const dropRm = (s) => { clearTimeout(s.timer); clearTimeout(s.unlockTimer); unlockRm(s); if (s.block) s.block.remove(); rms.delete(s.id); };
  const placeRm = (s) => {
    if (s.block.isConnected && s.d.contains(s.block)) return;
    const after = s.d.querySelector('[data-slot="alert-dialog-description"]') || s.d.querySelector('[data-slot="alert-dialog-title"]') || s.d.querySelector("h2");
    const footer = s.d.querySelector('[data-slot="alert-dialog-footer"]');
    if (after && after.parentElement) after.after(s.block);
    else if (footer) footer.before(s.block);
    else s.d.appendChild(s.block);
  };
  const showRm = (s, r) => { const b = countBlock(r); for (const old of s.d.querySelectorAll(".t3s-rmc")) old.remove(); s.block = b; placeRm(s); };
  const groupOf = (btn) => {
    try {
      return t3.above(btn, ({ memoizedProps: p }) => p && p.group && Array.isArray(p.group.memberProjects)
        ? { display: String(p.group.displayName || ""), members: p.group.memberProjects.slice(0, 50).map((m) => ({ id: String(m.id), env: String(m.environmentId), title: String(m.title), root: String(m.workspaceRoot) })) } : undefined, 60) ?? null;
    } catch {}
    return null;
  };
  const pageMembers = (clicked, title, lines) => {
    if (clicked && clicked.isConnected) return groupOf(clicked);
    const label = (RM_TITLE.exec(title) || [])[1], path = (lines.find((l) => l.startsWith("Path: ")) || "").slice(6);
    const fits = (g) => g && (path ? g.members.some((m) => m.title === label && m.root === path) : g.display === label);
    const found = new Map(Array.from(document.querySelectorAll("button"))
      .filter((b) => !b.closest('[role="alertdialog"]') && RM_BTN.test(b.textContent.trim()))
      .map(groupOf).filter(fits).map((g) => [JSON.stringify(g), g]));
    return found.size === 1 ? found.values().next().value : null;
  };
  const checkRm = (d) => {
    const s0 = rmOf(d);
    const titleEl = d.querySelector('[data-slot="alert-dialog-title"]') || d.querySelector("h2");
    const title = titleEl ? titleEl.textContent.trim() : "";
    const btns = Array.from(d.querySelectorAll("button"));
    const confirm = btns.find((b) => b.textContent.trim() === "Confirm");
    const cancel = btns.find((b) => b.textContent.trim() === "Cancel");
    const open = d.isConnected && d.hasAttribute("data-open");
    const desc = d.querySelector('[data-slot="alert-dialog-description"]');
    const lines = desc ? desc.textContent.split("\n").map((x) => x.trim()).filter(Boolean) : [];
    const sig = title + "\n" + lines.join("\n");
    const byClick = s0 && s0.sig === sig ? s0.byClick : !s0 && Date.now() - rmClickAt < 1500;
    if (!open || !confirm || !(RM_TITLE.test(title) || byClick)) { if (s0) dropRm(s0); return; }
    if (s0 && s0.sig === sig && s0.confirm === confirm) {
      if (!s0.done && !confirm.hasAttribute("data-t3s-rm-lock")) lockRm(s0);
      placeRm(s0);
      return;
    }
    if (s0) dropRm(s0);
    const id = Math.floor(Math.random() * 2 ** 31) + 1;
    const s = { id, d, sig, confirm, cancel, block: null, done: false, wasDisabled: confirm.hasAttribute("data-t3s-rm-lock") ? confirm.getAttribute("data-t3s-rm-lock") === "off" : confirm.disabled, byClick: !RM_TITLE.test(title) };
    const clicked = Date.now() - rmClickAt < 1500 ? rmClickBtn : null;
    rmClickAt = 0;
    rmClickBtn = null;
    rms.set(id, s);
    lockRm(s);
    s.timer = setTimeout(() => {
      if (rms.get(id) !== s || s.done) return;
      send({ t: "rmg-log", m: "remove box: no chat count after 6 seconds" });
      api.rmCountShow(id, { ok: false });
    }, 6000);
    showRm(s, null);
    if (cancel) {
      cancel.focus();
      setTimeout(() => {
        const a = document.activeElement;
        if (rms.get(id) === s && cancel.isConnected && a !== cancel && (!a || a === document.body || s.d.contains(a))) cancel.focus();
      }, 150);
    }
    const page = pageMembers(clicked, title, lines);
    send({ t: "rmg-count", id, title, lines: lines.slice(0, 40), members: page ? page.members : null, display: page ? page.display : null });
  };
  api.rmCountShow = (id, r) => {
    const s = rms.get(id);
    if (!s || s.done) return false;
    s.done = true;
    clearTimeout(s.timer);
    try { showRm(s, r && typeof r === "object" ? r : { ok: false }); } catch {
      try { showRm(s, { ok: false }); } catch { send({ t: "rmg-log", m: "remove box: the chat count could not be drawn; Confirm stays held" }); return false; }
    }
    s.unlockTimer = setTimeout(() => { if (rms.get(id) === s) unlockRm(s); }, 700);
    return true;
  };
  keep(() => { delete api.rmCountShow; });
  const scanRm = () => {
    for (const s of Array.from(rms.values())) if (!s.d.isConnected) dropRm(s);
    for (const d of document.querySelectorAll('[role="alertdialog"]')) checkRm(d);
  };
  const onSettings = () => /^#\/settings(?:[/?]|$)/i.test(location.hash);
  const mo = new MutationObserver((recs) => {
    if (!rms.size && document.documentElement.classList.contains("t3s-idle")) return;
    let hit = rms.size > 0;
    for (const r of recs) {
      if (hit) break;
      if (r.type === "attributes") { if (r.target.getAttribute && r.target.getAttribute("role") === "alertdialog") hit = true; continue; }
      for (const n of r.addedNodes) if (n.nodeType === 1 && (n.matches('[role="alertdialog"]') || n.querySelector('[role="alertdialog"]'))) { hit = true; break; }
    }
    if (hit) scanRm();
  });
  watch(mo, document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-open"] });
  if (api.role === "main") every(() => { if (rms.size || onSettings()) scanRm(); }, 400);
  listen(window, "click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!b) return;
    if (b.hasAttribute("data-t3s-rm-lock")) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!b.closest('[role="alertdialog"]') && RM_BTN.test(b.textContent.trim())) { rmClickAt = Date.now(); rmClickBtn = b; }
  }, true);
  listen(window, "keydown", (e) => {
    const a = document.activeElement;
    if (a && a.hasAttribute && a.hasAttribute("data-t3s-rm-lock") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  scanRm();
});
