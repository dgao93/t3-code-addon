
part("kernel", () => {
  const send = (m) => console.debug("__t3split__" + JSON.stringify(m));

  function scope(undo, name) {
    const steps = [], timers = new Set(), frames = new Set();
    let closed = false;
    const keep = (fn) => { if (typeof fn === "function") steps.push(fn); };
    const close = () => { while (steps.length) { try { steps.pop()(); } catch (e) { console.error("t3split teardown", ...(name ? [name] : []), e); } } };
    if (undo) undo(close);
    keep(() => { closed = true; for (const id of timers) clearTimeout(id); for (const id of frames) cancelAnimationFrame(id); });
    return {
      keep, close,
      listen(target, type, fn, options) { target.addEventListener(type, fn, options); keep(() => target.removeEventListener(type, fn, options)); },
      every(fn, ms) { const id = setInterval(fn, ms); keep(() => clearInterval(id)); return id; },
      later(fn, ms) { const id = setTimeout(() => { timers.delete(id); if (!closed) fn(); }, ms); timers.add(id); return id; },
      drop(id) { clearTimeout(id); timers.delete(id); },
      nextFrame(fn) { const id = requestAnimationFrame(() => { frames.delete(id); if (!closed) fn(); }); frames.add(id); },
      watch(observer, target, options) { keep(() => observer.disconnect()); observer.observe(target, options); return observer; },
      add(parent, el) { keep(() => el.remove()); parent.appendChild(el); return el; },
      share(owner, key, value) { owner[key] = value; keep(() => { if (owner[key] === value) delete owner[key]; }); return value; },
      replace(owner, key, ours, was = owner[key]) { owner[key] = ours; keep(() => { if (owner[key] === ours) owner[key] = was; }); },
    };
  }

  function holdEscape() {
    const de = document.documentElement;
    if (typeof window.__t3EscHoldOff === "function") window.__t3EscHoldOff();
    de.setAttribute("data-keybinding-capture", "");
    window.__t3EscHolds = (window.__t3EscHolds || 0) + 1;
    let live = true;
    const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); };
    const dn = (ev) => { if (ev.key !== "Escape") return; if (ev.repeat) eat(ev); else off(); };
    const up = (ev) => { if (ev.key === "Escape") { eat(ev); off(); } };
    const off = () => {
      window.removeEventListener("keydown", dn, true); window.removeEventListener("keyup", up, true); window.removeEventListener("blur", off);
      if (window.__t3EscHoldOff === off) window.__t3EscHoldOff = null;
      if (!live) return; live = false;
      window.__t3EscHolds = Math.max(0, (window.__t3EscHolds || 1) - 1);
      if (!window.__t3EscHolds && !de.classList.contains("t3d-dragging") && !de.classList.contains("t3s-sdrag")) de.removeAttribute("data-keybinding-capture");
    };
    window.__t3EscHoldOff = off;
    window.addEventListener("keydown", dn, true); window.addEventListener("keyup", up, true); window.addEventListener("blur", off);
  }

  function notices(k) {
    let el = null, timer = 0;
    k.keep(() => { clearTimeout(timer); if (el) el.remove(); el = null; });
    return (text) => {
      if (!el) { el = document.createElement("div"); el.id = "t3s-toast"; el.setAttribute("role", "status"); document.documentElement.appendChild(el); }
      el.textContent = String(text || "");
      el.classList.add("on");
      clearTimeout(timer);
      timer = setTimeout(() => { if (el) el.classList.remove("on"); }, 4000);
    };
  }
  return { send, scope, holdEscape, notices };
});
