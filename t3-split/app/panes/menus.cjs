"use strict";
const t3db = require("../../t3db.cjs");
const forkTree = require("../../forktree.cjs");

module.exports = (core) => {
  const { state, log, alive, zoomOf, call, toast, sleep, js, ORIGIN, isOurUrl, chatKey, hashOf } = core;
  const { t3Preload } = core.later;

  const PANE_MENU = "desktop:context-menu";
  const paneMenus = new WeakMap();
  function paneMenuInput(pane, event, input) {
    const wc = pane.view.webContents, pos = input?.position;
    if (core.disposed || pane.spare || !alive(wc) || event.sender !== wc || event.senderFrame !== wc.mainFrame ||
        !Number.isFinite(pos?.x) || !Number.isFinite(pos?.y) || pos.x < 0 || pos.y < 0) return input;
    const pop = pane.popout;
    const owner = pop ? (!pop.gone && !pop.docking && pop.win) : (state.panes.includes(pane) && state.win);
    if (!owner || owner.isDestroyed() || !alive(owner.webContents)) return input;
    const b = pane.view.getBounds(), z = zoomOf(wc), host = zoomOf(owner.webContents);
    const x = (b.x + pos.x * z) / host, y = (b.y + pos.y * z) / host;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return input;
    return { ...input, position: { ...pos, x, y } };
  }

  const FOLDER_ITEM = "t3s-change-folder";
  function folderChat(key) {
    const i = String(key || "").indexOf(":");
    if (i < 1 || key.slice(0, i) !== t3db.localEnv()) return null;
    const row = t3db.get("select t.thread_id as id, t.title, t.project_id as project, json_extract(t.payload_json, '$.worktreePath') as tree, p.workspace_root as root from orchestration_v2_projection_threads t left join projection_projects p on p.project_id = t.project_id where t.thread_id = ? and t.deleted_at is null and t.archived_at is null", key.slice(i + 1));
    return row ? { env: key.slice(0, i), ...row } : null;
  }
  function withFolderItem(items) {
    let move = null;
    const look = (list) => { for (const x of list || []) { if (x && x.id === "move-workspace") move = x; else if (x && x.children) look(x.children); } };
    look(items);
    if (!move) return null;
    const mine = { id: FOLDER_ITEM, label: "Change folder\u2026", ...(move.icon ? { icon: move.icon } : {}), ...(move.disabled ? { disabled: true } : {}) };
    const at = items.findIndex((x) => x === move || (x.children || []).includes(move));
    return [...items.slice(0, at + 1), mine, ...items.slice(at + 1)];
  }
  async function folderMenu(input, show, keyOf) {
    let chat = null, items = null;
    try { items = withFolderItem(input && input.items); if (items) chat = folderChat(await keyOf()); }
    catch (e) { log(`change folder: not offered: ${e && e.message || e}`); }
    if (!chat || !items) return show(input);
    const picked = await show({ ...input, items });
    if (picked !== FOLDER_ITEM) return picked;
    changeFolder(chat).catch((e) => { log(`change folder failed: ${e && e.stack || e}`); toast("Something went wrong while changing the folder. Check which heading the chat is under before trying again."); });
    return null;
  }
  const samePath = (a, b) => { const p = require("path"), n = (x) => p.resolve(String(x)).toLowerCase(); return !!a && !!b && n(a) === n(b); };
  async function until(ms, check) {
    for (const end = Date.now() + ms; ; await sleep(200)) {
      let v = null;
      if (core.disposed) return v;
      try { v = check(); } catch (e) { if (!t3db.isBusy(e)) throw e; }
      if (v || Date.now() > end) return v;
    }
  }
  async function changeFolder(chat) {
    const w = state.win, p = require("path"), name = chat.title || "this chat";
    if (state.folderBusy || !w || w.isDestroyed()) return;
    state.folderBusy = true;
    try {
      const from = chat.tree || chat.root;
      const res = await core.E.dialog.showOpenDialog(w, { title: `Folder for ${name}`, buttonLabel: "Use this folder", properties: ["openDirectory"], ...(from ? { defaultPath: from } : {}) });
      const dir = !res.canceled && res.filePaths && res.filePaths[0];
      if (!dir || core.disposed || w.isDestroyed()) return;
      if (p.parse(dir).root.toLowerCase() === p.resolve(dir).toLowerCase()) { toast("Choose a folder, not a whole drive"); return; }
      if (samePath(dir, from)) { toast(`${name} already works in ${p.basename(dir)}`); return; }
      const find = () => t3db.all("select project_id as id, workspace_root as root, archived_at as archived from projection_projects where deleted_at is null").filter((x) => samePath(x.root, dir)).sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0))[0];
      const read = await until(3000, () => ({ project: find() }));
      if (core.disposed || w.isDestroyed()) return;
      if (!read) { log("change folder: T3's projects could not be read; nothing changed"); toast(`T3 was too busy to look up ${p.basename(dir)}. Nothing was changed. Try again in a moment.`); return; }
      let project = read.project;
      if (project && project.archived) { toast(`T3 has ${p.basename(dir)} as an archived project. Unarchive it in Settings first.`); return; }
      if (!project) {
        const id = require("crypto").randomUUID();
        const made = await t3Action(CREATE_PROJECT, chat.env, { projectId: id, title: p.basename(dir), workspaceRoot: dir, createWorkspaceRootIfMissing: false, defaultModelSelection: null });
        project = await until(made.ok ? 8000 : 1000, find);
        if (core.disposed) return;
        if (!project) { log(`change folder: project not added: ${made.error || "no answer"}`); toast(`T3 did not confirm adding ${p.basename(dir)}. The chat was not moved.`); return; }
      }
      const regroup = () => { try { forkTree.push(); } catch (e) { log(`change folder: sidebar not refreshed: ${e && e.message || e}`); } };
      regroup();
      const moved = await t3Action(MOVE_CHAT, chat.env, { threadId: chat.id, target: { type: "project", projectId: project.id } });
      const now = await until(moved.ok ? 8000 : 1000, () => { const c = folderChat(`${chat.env}:${chat.id}`); return c && c.project === project.id && !c.tree; });
      if (core.disposed) return;
      regroup();
      log(`change folder: ${now ? "moved" : "not moved"}${moved.error ? `: ${moved.error}` : ""}`);
      toast(now ? `${name} now works in ${p.basename(dir)}` : moved.error ? `${name} was not moved. ${moved.error}` : `T3 did not confirm the move of ${name}. Check which heading it is under before trying again.`);
    } finally { state.folderBusy = false; }
  }
  const CREATE_PROJECT = "environment-data:commands:project:create", MOVE_CHAT = "environment-data:threads:move-workspace";
  function t3Action(label, env, input) {
    return js(state.win.webContents, `window.__t3split.t3Run(${JSON.stringify(label)}, ${JSON.stringify({ environmentId: env, input })})`, 20000, { ok: false, error: "" });
  }
  function installMainMenu(wc) {
    if (paneMenus.has(wc)) return;
    try {
      const ipc = wc.ipc;
      if (typeof core.E.ipcMain?._invokeHandlers?.get?.(PANE_MENU) !== "function" || typeof ipc?.handle !== "function" || typeof ipc.removeHandler !== "function") throw new Error("T3 menu handler unavailable");
      const forward = (event, input, ...rest) => {
        const handler = core.E.ipcMain._invokeHandlers.get(PANE_MENU);
        if (typeof handler !== "function") return null;
        const show = (next) => handler(event, next, ...rest);
        if (core.disposed || event.senderFrame !== wc.mainFrame) return show(input);
        return folderMenu(input, show, () => js(wc, "window.__t3forkTree && window.__t3forkTree.menuChat ? window.__t3forkTree.menuChat() : null", 500));
      };
      ipc.handle(PANE_MENU, forward);
      paneMenus.set(wc, forward);
      state.offs.push(() => releasePaneMenu(wc));
    } catch (err) { log("change folder: menu not available: " + err); }
  }
  function installPaneMenu(pane) {
    const wc = pane.view.webContents;
    if (paneMenus.has(wc)) return;
    try {
      const ipc = wc.ipc;
      if (typeof core.E.ipcMain?._invokeHandlers?.get?.(PANE_MENU) !== "function" ||
          typeof ipc?.handle !== "function" || typeof ipc.removeHandler !== "function")
        throw new Error("T3 menu handler unavailable");
      const forward = (event, input, ...rest) => {
        const handler = core.E.ipcMain._invokeHandlers.get(PANE_MENU);
        if (typeof handler !== "function") return null;
        let next = input;
        try { next = paneMenuInput(pane, event, input); }
        catch (err) { log("pane menu position unavailable: " + err); }
        if (core.disposed || pane.spare || event.senderFrame !== wc.mainFrame) return handler(event, next, ...rest);
        return folderMenu(next, (shown) => handler(event, shown, ...rest), () => chatKey(hashOf(wc)));
      };
      ipc.handle(PANE_MENU, forward);
      paneMenus.set(wc, forward);
    } catch (err) {
      log("pane menus: using file-link fallback: " + err);
    }
  }
  function releasePaneMenu(wc) {
    const handler = paneMenus.get(wc);
    if (!handler) return;
    paneMenus.delete(wc);
    try {
      const ipc = wc.ipc;
      if (!ipc._invokeHandlers || ipc._invokeHandlers.get(PANE_MENU) === handler) ipc.removeHandler(PANE_MENU);
    } catch (err) { log("pane menu cleanup: " + err); }
  }
  function syncFileMenuBounds(pane, bounds, owner = state.win) {
    if (paneMenus.has(pane.view.webContents)) return;
    const wc = pane.view.webContents;
    const transform = { x: bounds.x, y: bounds.y, paneZoom: zoomOf(wc), mainZoom: zoomOf(owner.webContents) };
    call(wc, `window.__t3split.fileMenuBounds = ${JSON.stringify(transform)}`);
  }

  state.helpers = new Set();
  let renameChain = Promise.resolve();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function renameGroup(key, title, old) {
    state.projectByHash = {};
    renameChain = renameChain
      .then(() => doRenameGroup(key, title, old))
      .catch((e) => { log(`rename group failed: ${e && e.stack || e}`); return false; })
      .then((saved) => {
        if (!saved && old != null && state.win && !state.win.isDestroyed()) call(state.win.webContents, `window.__t3split.undoRename(${JSON.stringify(key)}, ${JSON.stringify(title)}, ${JSON.stringify(old)})`);
        return saved;
      });
    return renameChain;
  }
  async function doRenameGroup(key, title, old) {
    const w = state.win;
    if (!w || w.isDestroyed()) return false;
    const view = new core.E.WebContentsView({
      webPreferences: {
        preload: t3Preload(),
        backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true,
      },
    });
    const wc = view.webContents;
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.on("will-navigate", (event, url) => { if (!isOurUrl(url)) event.preventDefault(); });
    state.helpers.add(wc);
    try {
      await wc.loadURL(`${ORIGIN}/#/settings/projects?project=${encodeURIComponent(key)}`);
      let ok = null;
      for (let i = 0; i < 60 && !ok && !core.disposed; i++) {
        await wait(250);
        ok = await wc.executeJavaScript(`(() => {
        const box = document.querySelector('input[aria-label="Project name"]');
        if (!box || box.disabled) return null;
        const old = ${JSON.stringify(old == null ? null : old)};
        if (old !== null && box.value.trim() !== old) return null;
        box.focus();
        box.setAttribute("data-t3s-typed", "");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(box, ${JSON.stringify(title)});
        box.dispatchEvent(new Event("input", { bubbles: true }));
        if (document.hasFocus()) box.blur();
        else box.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        return "typed";
      })()`);
      }
      if (!ok) { log(`rename group: no name box showing ${JSON.stringify(old)} for ${key}`); return false; }
      let seen = false;
      for (let i = 0; i < 40 && !seen && !core.disposed; i++) {
        await wait(250);
        seen = await js(wc, `(() => { const box = document.querySelector('input[aria-label="Project name"]');
        return !!box && !box.hasAttribute("data-t3s-typed") && box.value.trim() === ${JSON.stringify(title)}; })()`, 1000, false);
      }
      if (core.disposed) return false;
      log(`rename group ${key} -> ${JSON.stringify(title)}: ${seen ? "saved" : "T3 did not save it"}`);
      return seen;
    } finally {
      state.helpers.delete(wc);
      try { wc.close(); } catch {}
    }
  }

  return { until, changeFolder, installMainMenu, installPaneMenu, releasePaneMenu, syncFileMenuBounds, renameGroup,
    doRenameGroup };
};
