
part("t3", (use) => {
  const { isSection } = use("rules");
  function fiberOf(element) {
    const fiberKey = Object.keys(element).find(k => k.startsWith("__reactFiber"));
    const propsKey = Object.keys(element).find(k => k.startsWith("__reactProps"));
    if (!fiberKey) return null;
    let start = element[fiberKey];
    if (propsKey && start && start.memoizedProps !== element[propsKey] && start.alternate?.memoizedProps === element[propsKey]) start = start.alternate;
    return start;
  }
  function above(element, visit, limit = Infinity) {
    let fiber = fiberOf(element);
    for (let n = 0; fiber && n < limit; n++, fiber = fiber.return) { const got = visit(fiber); if (got !== undefined) return got; }
  }
  function down(start, visit, limit) {
    const stack = start ? [start] : [];
    for (let n = 0; stack.length && n < limit; n++) {
      const fiber = stack.pop(), got = visit(fiber);
      if (got !== undefined) return got;
      if (fiber.sibling) stack.push(fiber.sibling);
      if (fiber.child) stack.push(fiber.child);
    }
  }
  const inside = (element, visit, limit = 6000) => down(fiberOf(element)?.child, visit, limit);
  function top(fiber) {
    while (fiber?.return) fiber = fiber.return;
    return fiber?.stateNode?.current || fiber;
  }
  const everywhere = (element, visit, limit = 100000) => down(top(fiberOf(element)), visit, limit);
  const sidebar = () => document.querySelector('[data-slot="sidebar-inner"], [data-sidebar="sidebar"], main') || document.body;
  const findProps = (element, test) => inside(element, (fiber) => { const props = fiber.memoizedProps; return props && typeof props === "object" && test(props) ? props : undefined; }) ?? null;
  function hooks(fiber, visit) {
    let hook = fiber.memoizedState;
    for (let n = 0; hook && typeof hook === "object" && "next" in hook && n < 400; n++, hook = hook.next) { const got = visit(hook.memoizedState); if (got !== undefined) return got; }
  }
  const cells = (fiber) => { const data = fiber.updateQueue?.memoCache?.data; return Array.isArray(data) ? data.filter(Array.isArray) : []; };

  const isDraftStore = s => {
    try {
      const state = s && typeof s.getState === "function" && typeof s.subscribe === "function" && s.getState();
      return Boolean(state) && typeof state.setProviderModelOptions === "function" && typeof state.getComposerDraft === "function";
    } catch { return false; }
  };
  const storeIn = (fiber) => { try { return hooks(fiber, (value) => Array.isArray(value) && value.length === 2 && Array.isArray(value[1]) ? value[1].find(isDraftStore) : undefined); } catch {} };
  const draftStore = (form) => above(form, storeIn, 300) ?? inside(form, storeIn) ?? null;

  let t3Parts = null;
  async function modules() {
    if (t3Parts) return t3Parts;
    const got = { commands: new Map(), store: null, runner: null };
    const urls = [...new Set([...document.querySelectorAll('script[type="module"][src], link[rel="modulepreload"][href]')].map((x) => x.src || x.href))].filter((u) => u.startsWith(location.origin + "/"));
    for (const url of urls) {
      let mod; try { mod = await import(url); } catch { continue; }
      for (const key of Object.keys(mod)) {
        let v; try { v = mod[key]; } catch { continue; }
        if (!got.runner && typeof v === "function" && /\.run\(\w+,\s*\w+\)\),\s*\{\s*\.\.\.\w+,\s*label:\s*\w+\.label\s*\?\?\s*\w+\.label/.test(Function.prototype.toString.call(v))) got.runner = v;
        if (!v || typeof v !== "object") continue;
        if (!got.store && typeof v.getNodes === "function" && typeof v.subscribe === "function" && typeof v.refresh === "function") got.store = v;
        const proto = Object.getPrototypeOf(v);
        if (proto === Object.prototype || proto === null) for (const d of Object.values(Object.getOwnPropertyDescriptors(v))) {
          const c = d.value;
          if (c && typeof c === "object" && typeof c.label === "string" && typeof c.run === "function") got.commands.set(c.label, c);
        }
      }
    }
    if (got.store && got.runner && got.commands.size) t3Parts = got;
    return got;
  }
  async function run(label, args) {
    const say = (e) => String(e && (e.message || e) || "").slice(0, 200);
    try {
      const { commands, store, runner } = await modules(), command = commands.get(label);
      if (!command || !store || !runner) return { ok: false, error: "T3's own command was not found after an update." };
      const out = await runner(store, command, args, { reportFailure: false });
      if (out && out._tag === "Success") return { ok: true };
      let why = ""; const seen = new Set(); (function look(x, d) { if (why || !x || typeof x !== "object" || seen.has(x) || d > 6) return; seen.add(x); if (typeof x.reason === "string" || (x instanceof Error && x.message)) { why = typeof x.reason === "string" ? x.reason : x.message; return; } for (const k of Object.getOwnPropertyNames(x)) { let v; try { v = x[k]; } catch { continue; } look(v, d + 1); } })(out && out.cause, 0); return { ok: false, error: say(why) || "T3 refused it." };
    } catch (e) { return { ok: false, error: say(e) }; }
  }
  const START_TURN = "environment-data:commands:thread:start-turn";
  const startTurn = (form) => everywhere(form, (fiber) => cells(fiber).find((arr) => arr.length === 6 && arr[1] === START_TURN && arr[0]?.label === START_TURN &&
    typeof arr[0].run === "function" && typeof arr[5] === "function")?.[5]) ?? null;

  function newThread(standalone = false) {
    let scratch = null, create = null;
    const root = document.getElementById("root"), box = root && Object.keys(root).find((x) => x.startsWith("__reactContainer"));
    return down(top(fiberOf(sidebar()) || (box ? root[box] : null)), (fiber) => {
      for (const arr of cells(fiber)) for (const v of arr) {
        if (!v || typeof v !== "object") continue;
        if (!create && typeof v.handleNewThread === "function" && "defaultProjectRef" in v && "routeThreadRef" in v) create = v.handleNewThread;
        if (!standalone) { if (create) return create; continue; }
        if (typeof v.openScratchProject === "function" && typeof v.scratchWorkspaceRootFor === "function" && typeof v.startScratchThread === "function") scratch = v;
        if (create && scratch) return async (ref, options, valid) => {
          const env = ref.environmentId;
          if (ref.projectId !== null || !isSection(options?.group?.name) || !options.group.id || !valid() ||
              !scratch.scratchWorkspaceRootFor(env)) throw new Error("Section chat unavailable");
          const project = await scratch.openScratchProject(env);
          if (!project || project.environmentId !== env || typeof project.id !== "string" || !project.id || !valid())
            throw new Error("Standalone project unavailable or chat changed");
          const result = await create({ environmentId: env, projectId: project.id }, options);
          if (result?.draftId) window.__t3split?.noteSectionDraft?.(result.draftId, options.group, project);
          return result;
        };
      }
    }, 100000) ?? null;
  }

  return { fiberOf, above, inside, everywhere, sidebar, findProps, hooks, cells, draftStore, modules, run, startTurn, newThread };
});
