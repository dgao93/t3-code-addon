
part("frame/notices", () => ({ api, k }) => {
  const quiet = () => document.documentElement.classList.contains("t3s-idle") || (api.role === "main" && document.documentElement.classList.contains("t3s-panes-shown"));
  let scanT = 0, scanLast = 0, wasQuiet = quiet();
  const scanNow = () => {
    scanT = 0;
    if (quiet()) return;
    scanLast = Date.now();
    try { limitNotices(); } catch {}
  };
  const scanSoon = () => { if (!scanT) scanT = setTimeout(scanNow, Math.max(0, 700 - (Date.now() - scanLast))); };
  const scanMo = new MutationObserver(() => { if (!quiet()) scanSoon(); });
  k.watch(scanMo, document.body || document.documentElement, { childList: true, subtree: true, characterData: true });
  const classMo = new MutationObserver(() => { const q = quiet(); if (wasQuiet && !q) scanSoon(); wasQuiet = q; });
  k.watch(classMo, document.documentElement, { attributes: true, attributeFilter: ["class"] });
  k.every(() => { if (!quiet()) scanSoon(); }, 5000);
  k.keep(() => clearTimeout(scanT));

  const LIMIT_KEY = "t3s:dismissed-limit-notices";
  const LIMIT_BTN = /^(Wake now|Resume at reset|Resume now|Snooze until reset|Cancel auto-resume|Saving\.\.\.|Copy request for admin)$/;
  const readDismissed = () => { try { const a = JSON.parse(localStorage.getItem(LIMIT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const limitKey = (box) => {
    let text = box.textContent;
    for (const b of box.querySelectorAll("button")) { const w = b.textContent.trim(); if (w) text = text.split(w).join(""); }
    return `${location.hash}|${text.replace(/\s+/g, " ").trim()}`;
  };
  const limitNotices = () => {
    const scope = document.querySelector("main") || document.body;
    const found = document.evaluate(".//*[contains(text(), 'sage limit reached')]", scope, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    const dismissed = readDismissed();
    for (let i = 0; i < found.snapshotLength; i++) {
      const title = found.snapshotItem(i);
      let row = title.parentElement;
      while (row && row !== document.body && !row.querySelector("button")) row = row.parentElement;
      if (!row || row === document.body) continue;
      const box = row.closest("[data-composer-banner-surface]") || row;
      const words = Array.from(box.querySelectorAll("button")).map((b) => b.textContent.trim());
      if (!words.some((w) => LIMIT_BTN.test(w))) continue;
      if (box.querySelector('textarea,[contenteditable="true"],[data-chat-composer-main-surface]') || box.getBoundingClientRect().height > 120) continue;
      const key = limitKey(box);
      if (dismissed.includes(key)) {
        box.setAttribute("data-t3s-hidden", "");
        box.style.setProperty("display", "none", "important");
        continue;
      }
      if (box.hasAttribute("data-t3s-hidden")) { box.removeAttribute("data-t3s-hidden"); box.style.removeProperty("display"); }
      if (box.querySelector(".t3s-limit-x")) continue;
      const last = Array.from(box.querySelectorAll("button")).filter((b) => LIMIT_BTN.test(b.textContent.trim())).pop();
      if (!last) continue;
      const x = document.createElement("button");
      x.className = "t3s-limit-x";
      x.type = "button";
      x.title = "Dismiss";
      x.setAttribute("aria-label", "Dismiss");
      x.style.cssText = "display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin-left:6px;padding:0;border:0;border-radius:4px;background:transparent;color:#9E9E9E;cursor:pointer;align-self:center;flex-shrink:0";
      x.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
      x.addEventListener("mouseenter", () => { x.style.background = "#303030"; x.style.color = "#EFEFEF"; });
      x.addEventListener("mouseleave", () => { x.style.background = "transparent"; x.style.color = "#9E9E9E"; });
      x.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const now = limitKey(box);
        try { localStorage.setItem(LIMIT_KEY, JSON.stringify([...readDismissed().filter((k) => k !== now), now].slice(-50))); } catch {}
        box.setAttribute("data-t3s-hidden", "");
        box.style.setProperty("display", "none", "important");
      });
      last.insertAdjacentElement("afterend", x);
    }
  };
  scanSoon();
  k.keep(() => { document.querySelectorAll(".t3s-limit-x").forEach((b) => b.remove()); });
});
