"use strict";

module.exports = (state, GEN) => {
  const core = { state, GEN, ctx: null, E: null, disposed: false }, asked = new Set();

  core.later = new Proxy({}, { get(_, name) { asked.add(name); return (...args) => core[name](...args); } });
  core.add = (part) => { const made = part(core); core.give(made); return made; };
  core.give = (made) => { for (const name of Object.keys(made)) { if (name in core) throw new Error(`two pane parts give ${name}`); core[name] = made[name]; } };
  core.whole = () => { for (const name of asked) if (typeof core[name] !== "function") throw new Error(`no pane part gives ${name}`); };

  const MIN_PANE = 260;

  const log = (m) => core.ctx && core.ctx.log(m);
  function on(emitter, ev, fn) { emitter.on(ev, fn); state.offs.push(() => { try { emitter.removeListener(ev, fn); } catch {} }); }
  const alive = (wc) => !!wc && !wc.isDestroyed() && !(wc.isCrashed && wc.isCrashed());
  const zoomOf = (wc) => { try { return wc.getZoomFactor() || 1; } catch { return 1; } };
  const call = (wc, js) => { if (alive(wc)) wc.executeJavaScript(`window.__t3split && (${js})`).catch(() => {}); };

  const CAPTION = 40;
  function toast(text) { if (state.win && !state.win.isDestroyed()) call(state.win.webContents, `window.__t3split.toast && window.__t3split.toast(${JSON.stringify(String(text))})`); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function js(wc, code, ms = 2000, fallback = null) {
    if (!alive(wc)) return Promise.resolve(fallback);
    return Promise.race([wc.executeJavaScript(code).catch(() => fallback), sleep(ms).then(() => fallback)]);
  }

  core.give({ log, on, alive, zoomOf, call, sleep, js, toast, CAPTION, MIN_PANE });
  return core;
};
