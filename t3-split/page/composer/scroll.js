
part("composer/scroll", (use) => ({ listen, wants }) => {
  const SCROLL_SPEED = 0.5;
  function slowScroll(e) {
    if (!wants("slowScroll") || !e.cancelable || e.ctrlKey || e.defaultPrevented || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const sc = e.target instanceof Element ? e.target.closest(".messages-timeline-scroll") : null;
    if (!sc) return;
    for (let n = e.target; n && n !== sc; n = n.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) {
        const room = e.deltaY > 0 ? n.scrollHeight - n.clientHeight - n.scrollTop : n.scrollTop;
        if (room > 1) return;
      }
    }
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * sc.clientHeight : e.deltaY;
    if (Math.sign(px) !== Math.sign(scrollRest)) scrollRest = 0;
    scrollRest += px * SCROLL_SPEED;
    const step = Math.trunc(scrollRest);
    if (step) { sc.scrollTop += step; scrollRest -= step; }
  }
  let scrollRest = 0;
  listen(window, "wheel", slowScroll, { capture: true, passive: false });
});
