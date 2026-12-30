
part("shell", (use) => function shell(role, mountComposer, mountScheduled, mountGuard, gen) {
  const NS = "__t3split", { send, scope, holdEscape } = use("kernel");
  if (window[NS]) {
    if (window[NS].gen === gen) { window[NS].role = role; return window[NS].guardFailed ? "guard-failed: " + window[NS].guardFailed : "again"; }
    if ((window[NS].gen || 0) > gen) return "stale";
    try { window[NS].teardown(); } catch {}
    delete window[NS];
  }
  const api = { role, gen }, k = scope(), hold = window.__t3HoldEscape;
  api.teardown = k.close;
  k.keep(() => { if (window[NS] === api) delete window[NS]; });
  try { use("frame")(api, k, role); } catch (e) {
    k.close();
    if (window.__t3HoldEscape === holdEscape) { if (hold) window.__t3HoldEscape = hold; else delete window.__t3HoldEscape; }
    throw e;
  }
  window[NS] = api;
  const mountPart = (name, mount, failed) => {
    const own = scope(k.keep, name);
    try { own.keep(mount(api, own.keep)); } catch (e) { console.error("t3split " + name, e); own.close(); failed(String(e && e.message || e).slice(0, 200)); }
  };
  const partFailed = (name) => (why) => { (api.failed ||= {})[name] = why; send({ t: "part-failed", name, why }); };
  mountPart("typing box", mountComposer, partFailed("typing box"));
  mountPart("Scheduled", mountScheduled, partFailed("Scheduled"));
  mountPart("remove guard", mountGuard, (why) => { api.guardFailed = why; });
  return api.guardFailed ? "guard-failed: " + api.guardFailed : "ok";
});
