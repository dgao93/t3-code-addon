
part("sidebar/menus", (use) => (S) => {
  const W = window;
  const { holdEscape: holdKey } = use("kernel");
  const { rowOf, pageLog, folderList, t3Rows, toast, withRow, rowFns, later } = S;

  let escOff = null;
  const editors = new Set();
  function holdEscape() {
    if (escOff) escOff();
    if (typeof window.__t3HoldEscape === "function") { window.__t3HoldEscape(); return; }
    holdKey();
    escOff = window.__t3EscHoldOff;
  }
  function editName(span, current, save, opts) {
    if (span.querySelector("input")) return;
    const inp = document.createElement("input");
    inp.className = (opts && opts.cls) || "t3-rename"; inp.value = current; inp.spellcheck = false; inp.setAttribute("aria-label", (opts && opts.label) || "Name");
    inp.setAttribute("data-keybinding-capture", "");
    const old = span.textContent; span.textContent = ""; span.append(inp); inp.focus(); inp.select();
    let done = false;
    const finish = (ok) => {
      if (done) return; done = true;
      editors.delete(finish);
      window.removeEventListener("keydown", key, true);
      const v = inp.value.trim(); inp.remove(); span.textContent = old;
      if (ok && v !== current) save(v);
      if (opts && opts.done) opts.done(ok && v !== current);
    };
    const key = (e) => {
      if (document.activeElement !== inp) return;
      e.stopPropagation(); e.stopImmediatePropagation();
      if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); finish(e.key === "Enter"); if (e.key === "Escape") holdEscape(); }
    };
    editors.add(finish);
    window.addEventListener("keydown", key, true);
    inp.addEventListener("blur", () => finish(true));
    for (const ev of ["click", "pointerdown", "mousedown", "dblclick", "contextmenu"]) inp.addEventListener(ev, (e) => e.stopPropagation());
    if (opts && opts.input) inp.addEventListener("input", () => opts.input(inp.value));
  }
  function closePick() {
    if (!S.pick) return;
    const p = S.pick; S.pick = null;
    for (const f of p.offs) f();
    p.menu.remove();
    p.btn.removeAttribute("data-open");
  }
  function openPick(g, btn, projs, onSelect = null) {
    closePick();
    const menu = document.createElement("div");
    menu.className = "t3f-pick";
    menu.setAttribute("role", "menu");
    menu.setAttribute("data-slot", "menu-popup"); menu.setAttribute("data-open", "");
    menu.setAttribute("data-keybinding-capture", "");
    menu.innerHTML = onSelect ? '<div class="hd">Settled chat</div>' : '<div class="hd">New chat in</div>';
    const items = projs.map((p) => {
      const it = document.createElement("div");
      it.className = "it"; it.setAttribute("role", "menuitem"); it.tabIndex = -1; it.textContent = p.title;
      it.addEventListener("click", (e) => { e.stopPropagation(); closePick(); if (onSelect) onSelect(p); else S.startIn(g, p); });
      it.addEventListener("pointermove", () => { if (document.activeElement !== it) it.focus({ preventScroll: true }); });
      menu.append(it);
      return it;
    });
    for (const ev of ["pointerdown", "mousedown", "dblclick", "contextmenu"]) menu.addEventListener(ev, (e) => e.stopPropagation());
    const offs = [], whileOpen = (type, fn) => { W.addEventListener(type, fn, true); offs.push(() => W.removeEventListener(type, fn, true)); };
    S.pick = { menu, btn, g, offs };
    document.documentElement.appendChild(menu);
    const r = btn.getBoundingClientRect(), side = (folderList() || btn).getBoundingClientRect(), mr = menu.getBoundingClientRect();
    const w = Math.min(mr.width, Math.max(120, side.right - side.left - 16));
    menu.style.width = `${w}px`;
    const left = Math.max(side.left + 8, Math.min(r.right - w, side.right - w - 4));
    const h = menu.getBoundingClientRect().height;
    const top = r.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    menu.style.left = `${left}px`; menu.style.top = `${top}px`;
    btn.setAttribute("data-open", "");
    const back = document.activeElement;
    items[0].focus({ preventScroll: true });
    const key = (e) => {
      if (!S.pick) return;
      e.stopPropagation(); e.stopImmediatePropagation();
      const i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = items.length; items[((i < 0 ? (e.key === "ArrowDown" ? -1 : 0) : i) + (e.key === "ArrowDown" ? 1 : n - 1)) % n].focus({ preventScroll: true }); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (i >= 0) items[i].click(); }
      else if (e.key === "Escape") { e.preventDefault(); closePick(); holdEscape(); if (back && back.isConnected && back.focus) back.focus({ preventScroll: true }); }
      else if (e.key === "Tab") { e.preventDefault(); closePick(); if (back && back.isConnected && back.focus) back.focus({ preventScroll: true }); }
    };
    const outside = (e) => { if (S.pick && !menu.contains(e.target) && !btn.contains(e.target)) closePick(); };
    const shut = () => closePick();
    whileOpen("keydown", key);
    whileOpen("pointerdown", outside);
    whileOpen("wheel", shut);
    W.addEventListener("blur", shut); offs.push(() => W.removeEventListener("blur", shut));
  }
  function menuFor(h, e) {
    const li = t3Rows().get(h.id), row = li && rowOf(li);
    if (row) {
      withRow(li, () => row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: 2, buttons: 0, view: window })));
      return;
    }
    const p = rowFns();
    if (p && typeof p.onContextMenu === "function" && h.env) { S.menuKeys = [`${h.env}:${h.id}`]; S.menuAt = Date.now(); p.onContextMenu({ environmentId: h.env, threadId: h.id }, { x: e.clientX, y: e.clientY }, false); }
    else { pageLog(`menu: T3 draws no chat row now, so its chat menu cannot open for ${h.id}`); toast("Open a project folder to use this chat's menu."); }
  }
  function renameBox(h, fns) {
    const r = document.querySelector(`.t3f-hr[data-id="${CSS.escape(h.id)}"]`), span = r && r.querySelector(".t");
    if (!r || !span || span.querySelector("input")) return;
    const E = { environmentId: h.env, threadId: h.id };
    S.renaming = h.id;
    editName(span, h.title, (v) => { try { fns.onRenameTitleChange && fns.onRenameTitleChange(v); fns.onCommitRename && fns.onCommitRename(E, v); } catch (e) { pageLog(`rename failed: ${e && e.message || e}`); } }, {
      cls: "min-w-0 flex-1 -mx-1 rounded-sm bg-card px-1 text-sm font-medium text-card-foreground outline-none ring-1 ring-inset ring-input focus:ring-foreground",
      input: (v) => { try { fns.onRenameTitleChange && fns.onRenameTitleChange(v); } catch {} },
      done: (saved) => { if (!saved) { try { fns.onCancelRename && fns.onCancelRename(); } catch {} } S.renaming = null; later(() => { if (!S.stopped) { S.homeSig = ""; S.drawHome(); } }, 0); },
    });
  }
  function startRename(h) {
    const fns = rowFns();
    if (!fns || !h.env) { pageLog(`rename: T3 draws no chat row now; not started for ${h.id}`); toast("Open a project folder to rename this chat."); return; }
    try { fns.onStartRename && fns.onStartRename({ environmentId: h.env, threadId: h.id }, h.title); } catch {}
    renameBox(h, fns);
  }
  function watchRename(rows) {
    if (S.renaming) return;
    for (const h of S.home) {
      const li = rows.get(h.id);
      if (li && li.hasAttribute("data-t3f-home") && li.querySelector("input")) { const fns = rowFns(); if (fns) { renameBox(h, fns); return; } }
    }
  }
  const onMenuOpen = (event) => {
    const row = event.target && event.target.closest && event.target.closest("li[data-thread-item]");
    S.menuKeys = row ? [row.getAttribute("data-thread-item")] : []; S.menuAt = Date.now();
  };
  const endTyping = () => { for (const f of [...editors]) f(false); };
  const endEscape = () => { if (escOff) escOff(); };

  return { endTyping, endEscape, editors, holdEscape, editName, closePick, openPick, menuFor, startRename,
    watchRename, onMenuOpen };
});
