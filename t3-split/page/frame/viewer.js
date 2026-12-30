
part("frame/viewer", (use) => ({ api, k, listen, send }) => {
  const VIEWER_X = 'button[aria-label="Close image preview"],button[aria-label="Close video preview"]';
  const viewerDialog = () => {
    for (const d of document.querySelectorAll('[role="dialog"]')) {
      if (d.hasAttribute("data-closed") || d.hasAttribute("data-ending-style")) continue;
      if ((typeof d.className === "string" && d.className.includes("--media-width")) || d.querySelector(VIEWER_X)) return d;
    }
    return null;
  };
  let viewerWas = false, viewerSent = 0, vKept = null, vTimer = 0, vStop = null, vWaitT = 0, vWaitEl = null, vWaitRs = null;
  const vWaitEnd = () => {
    clearTimeout(vWaitT); vWaitT = 0;
    if (vWaitRs) { window.removeEventListener("resize", vWaitRs); vWaitRs = null; }
    if (vWaitEl) { vWaitEl.removeAttribute("data-t3s-vwait"); vWaitEl = null; }
    document.documentElement.classList.remove("t3s-viewer-wait");
  };
  const vStopRestore = () => { clearTimeout(vTimer); vTimer = 0; if (vStop) { for (const ev of ["wheel", "pointerdown", "keydown"]) window.removeEventListener(ev, vStop, true); vStop = null; } };
  const vAnchor = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const line = r.top + 8;
    let node = el, a = null;
    for (let d = 0; d < 12 && node; d++) {
      let pick = null, pickTop = Infinity;
      for (const c of node.children) {
        const cr = c.getBoundingClientRect();
        if (!cr.height) continue;
        const pos = getComputedStyle(c).position;
        if (pos === "sticky" || pos === "fixed") continue;
        if (cr.top <= line && cr.bottom > line) { pick = c; break; }
        if (cr.top > line && cr.top < pickTop) { pick = c; pickTop = cr.top; }
      }
      if (!pick) break;
      a = pick;
      if (pick.getBoundingClientRect().height < r.height) break;
      node = pick;
    }
    return a ? { a, off: a.getBoundingClientRect().top - r.top } : null;
  };
  const vRestore = (k) => {
    vStopRestore();
    const t0 = performance.now();
    vStop = () => vStopRestore();
    for (const ev of ["wheel", "pointerdown", "keydown"]) window.addEventListener(ev, vStop, true);
    const put = () => {
      vTimer = 0;
      if (performance.now() - t0 > 1200) { vStopRestore(); return; }
      if ((innerWidth !== k.cw || innerHeight !== k.ch) || performance.now() - t0 > 250) {
        for (const s of k.list) {
          if (!s.el.isConnected) continue;
          const max = s.el.scrollHeight - s.el.clientHeight;
          let want;
          if (s.bottom) want = max;
          else if (k.w === innerWidth && k.h === innerHeight) want = s.top;
          else if (s.anchor && s.anchor.a.isConnected && s.el.contains(s.anchor.a)) want = s.el.scrollTop + (s.anchor.a.getBoundingClientRect().top - s.el.getBoundingClientRect().top) - s.anchor.off;
          else want = Math.round(s.frac * max);
          want = Math.max(0, Math.min(max, want));
          if (Math.abs(s.el.scrollTop - want) > 1) s.el.scrollTop = want;
        }
      }
      vTimer = setTimeout(put, 60);
    };
    put();
  };
  listen(window, "resize", () => { if (vKept) vKept.changed = true; });
  const viewerCheck = () => {
    const open = !!viewerDialog();
    if (open !== viewerWas) {
      if (open) {
        vStopRestore();
        const h = document.documentElement;
        if (api.role === "pane" && !h.classList.contains("t3s-popout") && !h.classList.contains("t3s-viewer-full")) {
          let top = viewerDialog();
          while (top && top.parentElement && top.parentElement !== document.body) top = top.parentElement;
          if (top && top.parentElement === document.body) {
            vWaitEnd();
            vWaitEl = top;
            top.setAttribute("data-t3s-vwait", "");
            h.classList.add("t3s-viewer-wait");
            vWaitT = setTimeout(vWaitEnd, 700);
            const w0 = innerWidth, h0 = innerHeight;
            vWaitRs = () => { if (innerWidth > w0 || innerHeight > h0) { window.removeEventListener("resize", vWaitRs); vWaitRs = null; requestAnimationFrame(vWaitEnd); } };
            window.addEventListener("resize", vWaitRs);
          }
        }
        vKept = { w: innerWidth, h: innerHeight, changed: false, list: Array.from(document.querySelectorAll(".messages-timeline-scroll")).map((el) => {
          const max = el.scrollHeight - el.clientHeight;
          return { el, top: el.scrollTop, bottom: max - el.scrollTop < 4, frac: max > 0 ? el.scrollTop / max : 0, anchor: vAnchor(el) };
        }) };
      } else {
        vWaitEnd();
        const k = vKept;
        vKept = null;
        if (k && k.changed) { k.cw = innerWidth; k.ch = innerHeight; vRestore(k); }
      }
    } else if (!(open && Date.now() - viewerSent > 1500)) return;
    viewerWas = open;
    viewerSent = Date.now();
    send({ t: "viewer", open });
  };
  api.closeViewer = () => {
    const d = viewerDialog();
    if (!d) return false;
    const x = d.querySelector(VIEWER_X) || d.querySelector(":scope > button.absolute.top-0");
    if (x) x.click(); else d.click();
    viewerCheck();
    return true;
  };
  api.viewerFull = (on) => {
    const h = document.documentElement;
    h.classList.toggle("t3s-viewer-full", !!on);
    if (on && vWaitEl && vKept && (innerWidth > vKept.w || innerHeight > vKept.h)) requestAnimationFrame(vWaitEnd);
  };

  const isDlg = (n) => n.nodeType === 1 && (n.getAttribute("role") === "dialog" || !!n.querySelector('[role="dialog"]'));
  const viewerObs = new MutationObserver((recs) => {
    for (const r of recs) {
      if (r.type === "childList" && r.target.closest && r.target.closest(".messages-timeline-scroll")) continue;
      if (r.type === "attributes" ? r.target.getAttribute("role") === "dialog" : (Array.prototype.some.call(r.addedNodes, isDlg) || Array.prototype.some.call(r.removedNodes, isDlg))) { viewerCheck(); return; }
    }
  });
  k.keep(() => { vStopRestore(); vWaitEnd(); document.documentElement.classList.remove("t3s-viewer-full", "t3s-viewer-over"); });
  if (document.body) k.watch(viewerObs, document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-open", "data-closed", "data-ending-style", "data-state", "role"] });
  k.every(viewerCheck, 300);
  viewerCheck();
});
