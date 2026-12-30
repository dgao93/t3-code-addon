
part("frame/rename", (use) => ({ api, k, listen, send }) => {
  const { holdEscape } = use("kernel");

  let editor = null;
  const groupName = (btn) => {
    const c = btn.cloneNode(true);
    c.querySelectorAll('[data-slot="project-monogram"],svg').forEach((n) => n.remove());
    return c.textContent.trim();
  };
  const headerFor = (key) => Array.from(document.querySelectorAll('button[data-sidebar-row^="folder:"]')).find((b) => b.dataset.sidebarRow === "folder:" + key) || null;
  const nameLeaf = (btn, text) => btn && Array.from(btn.querySelectorAll("span")).find((n) => !n.closest('[data-slot="project-monogram"]') && n.children.length === 0 && n.textContent.trim() === text);
  const closeEditor = (commit) => {
    if (!editor) return;
    const { box, key, old } = editor;
    editor = null;
    cancelAnimationFrame(box.__raf);
    if (box.__keys) window.removeEventListener("keydown", box.__keys, true);
    const title = box.value.trim();
    box.remove();
    if (commit && title && title !== old) {
      const leaf = nameLeaf(headerFor(key), old);
      if (leaf) leaf.textContent = title;
      send({ t: "rename-group", key, title, old });
    }
  };
  api.closeEditor = closeEditor;
  api.undoRename = (key, title, old) => { const leaf = nameLeaf(headerFor(key), title); if (leaf) leaf.textContent = old; };
  const openEditor = (btn) => {
    closeEditor(false);
    const old = groupName(btn);
    const box = document.createElement("input");
    box.id = "t3s-rename";
    box.value = old;
    box.setAttribute("aria-label", "Group name");
    box.spellcheck = false;
    box.setAttribute("data-keybinding-capture", "");
    box.maxLength = 48;
    const key = btn.dataset.sidebarRow.slice("folder:".length);
    let hdr = btn, name = nameLeaf(btn, old) || btn;
    const place = () => {
      if (!editor || editor.box !== box) return;
      if (!hdr.isConnected) {
        const again = headerFor(key);
        if (again) { hdr = again; name = nameLeaf(again, old) || again; }
      }
      if (!hdr.isConnected) { box.__raf = requestAnimationFrame(place); return; }
      const btn = hdr;
      const r = btn.getBoundingClientRect(), n = name.getBoundingClientRect();
      const left = name === btn ? r.left + 4 : n.left - 6;
      const right = name === btn ? r.right - 4 : n.right + 6;
      box.style.left = `${left}px`;
      box.style.top = `${r.top + 3}px`;
      box.style.width = `${Math.max(80, right - left)}px`;
      box.style.height = `${Math.max(20, r.height - 6)}px`;
      box.__raf = requestAnimationFrame(place);
    };
    box.style.font = getComputedStyle(name).font;
    document.documentElement.appendChild(box);
    editor = { box, key, old };
    place();
    box.focus();
    box.select();
    const keys = (k) => {
      if (!editor || editor.box !== box) { window.removeEventListener("keydown", keys, true); return; }
      if (k.isComposing || (k.key !== "Enter" && k.key !== "Escape")) return;
      k.preventDefault(); k.stopImmediatePropagation();
      window.removeEventListener("keydown", keys, true);
      closeEditor(k.key === "Enter");
      if (k.key === "Escape" && k.isTrusted) holdEscape();
    };
    window.addEventListener("keydown", keys, true);
    box.__keys = keys;
    box.addEventListener("keydown", (k) => k.stopPropagation());
    box.addEventListener("blur", () => { if (document.hasFocus()) closeEditor(true); });
    for (const ev of ["pointerdown", "mousedown", "click", "dblclick"]) box.addEventListener(ev, (x) => x.stopPropagation());
  };
  api.renameFolder = (key) => { if (api.role !== "main" || typeof key !== "string") return; const b = headerFor(key); if (b) openEditor(b); };
  listen(document, "contextmenu", (e) => {
    if (api.role !== "main" || !e.isTrusted) return;
    const b = e.target && e.target.closest && e.target.closest('button[data-sidebar-row^="folder:"]:not([data-sidebar-row$=":more"])');
    send(b ? { t: "folder-ctx", key: b.dataset.sidebarRow.slice("folder:".length) } : { t: "folder-ctx" });
  }, true);
  k.keep(() => closeEditor(false));
});
