
part("frame/reports", (use) => ({ api, k, send, sidebarRight }) => {
  const { isSection } = use("rules");
  let lastSidebar = -1;

  let roEl = null;
  const reportEdge = (r) => {
    lastSidebar = r;
    document.documentElement.style.setProperty("--t3s-sbr", `${Math.max(0, r)}px`);
    send({ t: "sidebar", right: r });
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
    if (api.role !== "main") return;
    const r = sidebarRight();
    if (r !== lastSidebar) reportEdge(r);
  }) : null;
  const watchSidebar = () => {
    if (!ro || api.role !== "main") return;
    const c = document.querySelector('[data-slot="sidebar-container"]');
    if (c !== roEl) { if (roEl) ro.unobserve(roEl); roEl = c; if (c) ro.observe(c); }
  };
  k.keep(() => { if (ro) ro.disconnect(); roEl = null; });
  let draftRoute = "", currentDraft = null, retryDraftUntil = 0, nextDraftRead = 0;
  const draftKey = "t3code:composer-drafts:v1";
  const clearDraftLabels = () => {
    for (const el of document.querySelectorAll("[data-t3s-section-label]")) el.removeAttribute("data-t3s-section-label");
  };
  function syncSectionDraft(createdId, group, project) {
    const hash = location.hash.startsWith("#/draft/") ? location.hash : "";
    const changed = hash !== draftRoute;
    if (changed) { draftRoute = hash; retryDraftUntil = Date.now() + 3000; nextDraftRead = 0; }
    const id = hash.slice(8);
    let next = changed ? null : currentDraft;
    const destination = (g,p) => {
      if (g && (!g.id || !isSection(g.name))) return null;
      if (!g && (!p?.projectId || !p.environmentId)) return null;
      return { hash, groupId: g?.id || "", name: (g?.name || "").trim(), projectId: p?.projectId || p?.id || "", env: p?.environmentId || "" };
    };
    if (id && createdId === id) { next = destination(group, project); retryDraftUntil = 0; }
    else if (id && Date.now() >= nextDraftRead && Date.now() <= retryDraftUntil) {
      nextDraftRead = Date.now() + 500;
      try {
        const session = JSON.parse(localStorage.getItem(draftKey) || "{}").state?.draftThreadsByThreadKey?.[id];
        if (session) {
          retryDraftUntil = 0;
          next = session.promotedTo ? null : destination(session.group, session);
        }
      } catch {}
    }
    if (next !== currentDraft) {
      currentDraft = next;
      api.sectionDraft = next;
      if (api.role === "main") window.dispatchEvent(new CustomEvent("t3split-focus"));
      else send({ t: "section-draft", draft: next });
      clearDraftLabels();
    }
    if (!next?.groupId) return;
    for (const el of document.querySelectorAll("[data-draft-project-trigger], header [data-slot=workspace-breadcrumb-text]")) {
      const picker = el.hasAttribute("data-draft-project-trigger");
      const name = (picker ? el.getAttribute("aria-label") : el.textContent) || "";
      const mark = /^no project$/i.test(name.trim());
      if (mark && el.getAttribute("data-t3s-section-label") !== next.name) el.setAttribute("data-t3s-section-label", next.name);
      else if (!mark && el.hasAttribute("data-t3s-section-label")) el.removeAttribute("data-t3s-section-label");
    }
  }
  api.noteSectionDraft = syncSectionDraft;
  k.keep(clearDraftLabels);
  api.stills = (shot) => {
    document.getElementById("t3s-stills")?.remove();
    if (!shot) return true;
    const box = document.createElement("div");
    box.id = "t3s-stills";
    box.setAttribute("aria-hidden", "true");
    for (const s of shot.list) {
      const img = document.createElement("img");
      img.alt = "";
      img.draggable = false;
      if (s.src) img.src = s.src;
      box.append(img);
    }
    document.body.append(box);
    api.placeStills(shot);
    const drawn = Promise.all(Array.from(box.children, (img) => img.decode().catch(() => {})));
    return drawn.then(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 60); })).then(() => {
      if (!box.isConnected) return false;
      const covers = Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).some((d) => {
        if (d.hasAttribute("data-closed") || d.hasAttribute("data-ending-style") || d.getAttribute("data-state") === "closed") return false;
        const cs = getComputedStyle(d);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.pointerEvents === "none") return false;
        const b = d.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && box.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
      });
      if (covers) box.remove();
      return !covers;
    });
  };
  api.placeStills = (at) => {
    const box = document.getElementById("t3s-stills");
    if (!box) return;
    const put = (el, x, y, w, h) => { el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.width = `${w}px`; el.style.height = `${h}px`; };
    put(box, at.left, at.top, at.width, at.height);
    at.list.forEach((s, i) => { if (box.children[i]) put(box.children[i], s.x, s.y, s.w, s.h); });
  };
  k.keep(() => api.stills(null));
  api.hasVisibleDialog = () => Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).some((d) => {
    if (d.hasAttribute("data-closed") || d.hasAttribute("data-ending-style") || d.getAttribute("data-state") === "closed") return false;
    if (d.matches('[data-slot="popover-popup"][role="dialog"][aria-label="Update release notes"][data-starting-style]:not([aria-modal="true"])')) return false;
    const cs = getComputedStyle(d);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const b = d.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && b.right > sidebarRight() + 40;
  });
  let lastDialog = false;
  api.timer = k.every(() => {
    syncSectionDraft();
    if (api.role !== "main") return;
    watchSidebar();
    const r = sidebarRight();
    if (r !== lastSidebar) reportEdge(r);
    const dlg = api.hasVisibleDialog();
    if (dlg !== lastDialog) { lastDialog = dlg; send({ t: "dialog", open: dlg }); }
  }, 250);
});
