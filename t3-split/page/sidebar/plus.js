
part("sidebar/plus", (use) => (S) => {
  const W = window;
  const { send } = use("kernel");
  const { newThreadFn, projRefOf, pageLog, folderBtn, toast, closePick, openPick, groupKeys, HOME_FOLD, nameOf,
    homeFolded, isFolded, drawHome } = S;

  function projectsOf(g) {
    const by = new Map();
    for (const h of S.home) {
      if (h.group !== g || !h.proj || h.proj.scratch || !h.env || !h.gobj || by.has(h.proj.id)) continue;
      by.set(h.proj.id, { id: h.proj.id, title: h.proj.title || h.proj.id, env: h.env, group: h.gobj, seed: `${h.env}:${h.id}` });
    }
    return [...by.values()].sort((a, b) => a.title.localeCompare(b.title));
  }
  function sectionTarget(g) {
    const h = S.home.find(row => row.group === g && row.env && row.gobj?.id), group = h && S.sectionGroup(h.env, g);
    return group && { id: null, env: h.env, group, seed: `${h.env}:${h.id}`, title: nameOf(g) };
  }
  let plusAt = 0, sectionDeadline = 0;
  function startIn(g, p) {
    const ref = { environmentId: p.env, projectId: p.id };
    if (document.documentElement.classList.contains("t3s-split")) {
      send({ t: "new-in-group", project: ref, group: p.group, seed: p.seed, title: p.title });
      return;
    }
    const standalone = p.id === null;
    const fn = newThreadFn(standalone);
    if (standalone && !fn) { toast("Standalone chat unavailable. Right-click + to choose a project."); return; }
    if (!fn) { pageLog(`+ of ${g}: T3's new-chat function was not found; nothing started`); toast("Could not start a chat here. Use T3's New thread button."); return; }
    pageLog(`+ of ${g}: new chat in ${p.title}`);
    const before = location.hash, deadline = Date.now() + 8000;
    if (standalone) sectionDeadline = deadline;
    const valid = () => !S.stopped && location.hash === before && Date.now() < deadline &&
      !document.documentElement.classList.contains("t3s-split") && sectionTarget(g)?.group.id === p.group.id;
    Promise.resolve().then(() => standalone ? fn(ref, { group: p.group }, valid) : fn(ref, { group: p.group }))
      .then(result => { if (!standalone && !S.stopped && result?.draftId) W.__t3split?.noteSectionDraft?.(result.draftId, p.group, ref); })
      .catch((e) => { if (!S.stopped) { pageLog(`+ of ${g}: failed: ${e && e.message || e}`); toast("Could not start the chat"); } })
      .finally(() => { if (standalone && sectionDeadline === deadline) sectionDeadline = 0; });
  }
  function onPlus(g, btn, choose = false) {
    if (S.pick && S.pick.btn === btn) { closePick(); return; }
    if (Date.now() < sectionDeadline) return;
    if (!choose && Date.now() - plusAt < 700) return;
    if (!choose) {
      const target = sectionTarget(g);
      if (!target) { toast(`${nameOf(g)} is unavailable`); return; }
      plusAt = Date.now();
      if (isFolded(g)) {
        for (const key of [g, ...groupKeys(g)]) homeFolded.delete(key);
        try { localStorage.setItem(HOME_FOLD, JSON.stringify([...homeFolded])); } catch {}
        S.homeSig = ""; drawHome();
      }
      startIn(g, target);
      return;
    }
    const projs = projectsOf(g);
    if (!projs.length) { toast("No project to start a chat in"); return; }
    openPick(g, btn, projs);
  }
  const onFolderPlus = (e) => {
    if (e.button !== 0 || !document.documentElement.classList.contains("t3s-split")) return;
    const b = e.target && e.target.closest ? e.target.closest('[data-sidebar-action-for^="folder:"]') : null;
    const li = b && b.closest("li"), fb = li && folderBtn(li), ref = fb && projRefOf(fb);
    if (!ref) return;
    const id = ref.id, env = ref.env;
    e.preventDefault(); e.stopImmediatePropagation();
    if (Date.now() - plusAt < 700) return;
    plusAt = Date.now();
    send({ t: "new-in-group", project: { environmentId: env, projectId: id }, group: null, seed: null, title: (fb.querySelector("span.truncate") || {}).textContent || "" });
  };

  return { projectsOf, sectionTarget, startIn, onPlus, onFolderPlus };
});
