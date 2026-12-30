
part("sidebar/viewport", (use) => (S) => {
  const W = window;
  const { setStyle, folderList, inSidebar } = S;

  const ORIG_ANIMATE = W.__t3fOrigAnimate || (W.__t3fOrigAnimate = Element.prototype.animate);
  const isListRow = (el) => el && el.tagName === "LI" && el.parentElement && el.parentElement.tagName === "UL" && inSidebar(el.parentElement);
  const isSlide = (kf) => Array.isArray(kf) && kf.length > 0 && kf.every((f) => f && typeof f === "object" && Object.keys(f).every((k) => k === "opacity" || k === "offset" || (k === "transform" && /^translateY\([^)]*\)$/.test(String(f[k]).trim()))));
  const noSlide = function (kf, opts) {
    if (!S.stopped && isListRow(this) && isSlide(kf)) {
      if (this.getAttribute("aria-hidden") === "true" && this.inert) this.style.visibility = "hidden";
      return ORIG_ANIMATE.call(this, kf, { duration: 0 });
    }
    return ORIG_ANIMATE.call(this, kf, opts);
  };
  function updateFade() {
    if (!S.sidebarViewport) return;
    const { clientHeight, scrollHeight, scrollTop } = S.sidebarViewport;
    S.sidebarViewport.toggleAttribute("data-t3f-more-below", clientHeight > 0 && scrollHeight > clientHeight && scrollHeight - clientHeight - scrollTop > 1);
  }
  function bindViewport(viewport) {
    if (S.sidebarViewport !== viewport) {
      if (S.sidebarViewport) {
        S.sidebarViewport.removeEventListener("scroll", updateFade);
        S.sidebarViewport.removeAttribute("data-t3f-more-below");
        S.sidebarViewport.style.removeProperty("scroll-padding-top");
      }
      S.sidebarViewport = viewport;
      if (viewport) viewport.addEventListener("scroll", updateFade, { passive: true });
    }
    updateFade();
  }
  function updateSidebarEdges() {
    const list = folderList();
    if (list && S.sidebarViewport?.contains(list)) {
      updateFade();
    } else {
      let viewport = list;
      const boundary = list?.closest('[data-slot="sidebar-inner"],[data-sidebar="sidebar"]') || document.body;
      while (viewport && viewport !== boundary && !/^(auto|scroll|overlay)$/.test(getComputedStyle(viewport).overflowY)) {
        viewport = viewport.parentElement;
      }
      bindViewport(viewport === boundary ? null : viewport);
    }
    if (S.sidebarViewport && S.queuePanel?.isConnected) {
      const top = S.queueMode === "archive" ? S.queuePanel.firstElementChild : S.queuePanel;
      setStyle(S.sidebarViewport, "scroll-padding-top", Math.round(top.offsetHeight || 0) + "px");
    }
    const scale = W.devicePixelRatio || 1;
    const children = document.querySelectorAll(".t3s-sched .t3s-member");
    const offsets = Array.from(children, child => child.getBoundingClientRect().left);
    children.forEach((child, index) => {
      const offset = offsets[index];
      setStyle(child, "--t3f-ex", (Math.round((offset + 40) * scale) / scale - offset) + "px");
      setStyle(child, "--t3f-w", 1 / scale + "px");
    });
  }

  return { ORIG_ANIMATE, noSlide, updateFade, bindViewport, updateSidebarEdges };
});
