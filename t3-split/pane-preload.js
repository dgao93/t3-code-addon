
"use strict";
if (process.argv.includes("--t3split-pane")) {
  try {
    require("electron").contextBridge.executeInMainWorld({
      func: () => {
        const real = window.matchMedia.bind(window);
        const phone = /\(\s*max-width:\s*(639|767)(\.\d+)?px\s*\)/;
        window.matchMedia = (q) => {
          if (!phone.test(String(q))) return real(q);
          const m = real("not all");
          try { Object.defineProperty(m, "media", { value: String(q) }); } catch {}
          return m;
        };
      },
    });
  } catch (e) {
    console.error("t3-split pane preload", e);
  }
}
