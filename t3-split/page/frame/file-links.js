
part("frame/file-links", (use) => ({ api, role, listen, send }) => {
  const t3 = use("t3");

  const OPEN_FILE = "environment-data:shell:open-in-editor";
  let localHost = null;
  if (window.desktopBridge?.getHostEnvironmentId) (async () => {
    try {
      const host = await window.desktopBridge.getHostEnvironmentId(), { commands, store, runner } = await t3.modules();
      if (host && store && runner && commands.has(OPEN_FILE)) { localHost = host; return; }
    } catch {}
    send({ t: "file-fallback" });
  })();
  listen(window, "click", async (event) => {
    if (!localHost || !use("options").isOn(api.options, "fileLinks") || !event.isTrusted || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
    const link = event.target?.closest?.("a.chat-markdown-file-link");
    if (!link) return;
    const props = t3.above(link, ({ memoizedProps: p }) => typeof p?.resolveDragPath === "function" ? p : undefined);
    if (!props || props.environmentId !== localHost || typeof props.onOpen !== "function") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.detail > 1) return;
    try {
      const path = String(await props.resolveDragPath() || "").replace(/(?::\d+){1,2}(?:-\d+(?::\d+)?)?$/, "");
      if (!path) throw new Error("no path");
      const result = await api.t3Run(OPEN_FILE, { environmentId: props.environmentId, input: { cwd: path, editor: "file-manager" } });
      if (!result.ok) api.toast("Windows could not open this file. Check its location and default app.");
    } catch {
      api.toast("T3 could not resolve or open this file.");
    }
  }, true);

  function positionFileMenu(event) {
    const bounds = api.fileMenuBounds;
    if (!bounds && (event.clientX || event.clientY)) return;
    const link = event.target?.closest?.(".chat-markdown-file-link");
    if (!link || (event.type === "click" && !link.matches('[aria-haspopup="menu"]'))) return;
    let x = event.clientX, y = event.clientY;
    if (!x && !y) {
      const rect = link.getBoundingClientRect();
      x = rect.left; y = rect.bottom;
    }
    Object.defineProperties(event, {
      clientX: { configurable: true, value: bounds ? (bounds.x + x * bounds.paneZoom) / bounds.mainZoom : x },
      clientY: { configurable: true, value: bounds ? (bounds.y + y * bounds.paneZoom) / bounds.mainZoom : y },
    });
  }
  if (role === "pane") {
    listen(window, "contextmenu", positionFileMenu, true);
    listen(window, "click", positionFileMenu, true);
  }
});
