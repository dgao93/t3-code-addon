
part("sidebar/sections", (use) => (S) => {
  const W = window;
  const { send } = use("kernel");
  const { shut, INDENT, MAX, COLOR, queue, rowOf, setStyle, setAttr, openNow, t3Rows, isShelved, hideTip, editors,
    editName, closePick, menuFor, startRename, watchRename, ATTN, worstKind, progressOf, familyMark, markEl,
    queueEntries, rowOrder, groupKeys, savedFor, saveFor, stateOf, skipped, unanchor, dismissWoke, slotFor, later } = S;

  const HOME_FOLD = "t3f-home-folded", HOME_NAMES = "t3f-home-names";
  const MORE_CLS = "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground aria-disabled:cursor-default";
  const showMore = W.__t3fShowMore instanceof Set ? W.__t3fShowMore : (W.__t3fShowMore = new Set());
  let homeNames = (() => { try { const o = JSON.parse(localStorage.getItem(HOME_NAMES) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } })();
  const nameOf = (g) => { const saved = savedFor(homeNames, g); return typeof saved === "string" && saved ? saved : g; };
  let homeFolded = new Set((() => { try { const a = JSON.parse(localStorage.getItem(HOME_FOLD) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } })());
  const isFolded = (g) => homeFolded.has(g) || groupKeys(g).some((key) => homeFolded.has(key));
  let homeBoxes = new Map();
  function openHome(h) {
    const li = t3Rows().get(h.id), row = li && rowOf(li);
    if (row) {
      const was = li.hasAttribute("inert"); li.removeAttribute("inert");
      try { row.click(); } finally { if (was && li.isConnected) li.setAttribute("inert", ""); }
    } else if (h.route) send({ t: "open-beside", hash: h.route });
  }
  const dropBox = (b) => { if (b.querySelector("input.t3-rename")) for (const f of [...editors]) f(false); if (S.pick && b.contains(S.pick.btn)) closePick(); b.remove(); };
  let homePress = 0, drawWanted = false;
  const onHomeDown = (e) => { if (e.button === 0 && e.target && e.target.closest && e.target.closest(".t3f-home")) homePress = Date.now(); };
  const onHomeUp = () => { if (!homePress) return; homePress = 0; if (drawWanted) { drawWanted = false; later(() => { if (!S.stopped) { S.homeSig = ""; drawHome(); } }, 0); } };
  function makeBox(g) {
    const box = document.createElement("li");
    box.className = "t3f-home";
    box.setAttribute("data-group", g);
    box.innerHTML = '<div class="t3f-hh" role="button" tabindex="0"><span class="n"></span><button type="button" class="t3f-plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg></button><svg class="hcv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></div><div class="t3f-hrows"></div>';
    const hh = box.querySelector(".t3f-hh");
    const plus = box.querySelector(".t3f-plus");
    plus.disabled = !!S.health?.includes("new chat");
    const heading = document.createElement("div");
    heading.className = "t3f-heading";
    box.prepend(heading);
    heading.append(hh, plus);
    plus.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); S.onPlus(g, plus); });
    plus.addEventListener("contextmenu", (e) => {
      e.preventDefault(); e.stopPropagation(); S.onPlus(g, plus, true);
    });
    plus.addEventListener("dblclick", (e) => e.stopPropagation());
    plus.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); });
    const fold = () => { const keys = [g, ...groupKeys(g)]; if (isFolded(g)) keys.forEach((key) => homeFolded.delete(key)); else keys.forEach((key) => homeFolded.add(key)); try { localStorage.setItem(HOME_FOLD, JSON.stringify([...homeFolded])); } catch {} S.homeSig = ""; drawHome(); };
    hh.addEventListener("click", fold);
    hh.addEventListener("contextmenu", (e) => {
      if (e.target.closest && e.target.closest("input")) return;
      e.preventDefault();
      if (e.target.closest && e.target.closest(".t3f-plus")) return;
      if (hh.querySelector(".n input")) return;
      const n = hh.querySelector(".n");
      editName(n, nameOf(g), (v) => {
        saveFor(homeNames, g, v && v !== g ? v : undefined);
        try { localStorage.setItem(HOME_NAMES, JSON.stringify(homeNames)); } catch {}
        S.homeSig = ""; drawHome();
      }, { label: `Local name for ${g}, shown only in this sidebar. The T3 group stays ${g}.` });
    });
    hh.addEventListener("keydown", event => {
      if (event.target !== hh || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.key === "Enter" || event.key === " " || (event.key === "ArrowLeft" && !isFolded(g)) || (event.key === "ArrowRight" && isFolded(g))) {
        event.preventDefault();
        event.stopPropagation();
        fold();
      }
    });
    for (const ev of ["pointerdown", "mousedown", "dblclick", "contextmenu"]) box.addEventListener(ev, (e) => e.stopPropagation());
    homeBoxes.set(g, box);
    return box;
  }
  function drawHeading(g, box, fcs, away, homeKind) {
    { const n = box.querySelector(".t3f-hh .n"); if (!n.querySelector("input")) n.textContent = nameOf(g); }
    {
      const pl = box.querySelector(".t3f-plus"), np = S.projectsOf(g).length;
      pl.hidden = !S.sectionTarget(g);
      pl.title = `New chat in ${nameOf(g)}${np ? ". Right-click to choose a project." : ""}`;
      pl.setAttribute("aria-label", pl.title);
    }
    {
      const hh = box.querySelector(".t3f-hh"), local = nameOf(g) !== g;
      hh.setAttribute("aria-expanded", isFolded(g) ? "false" : "true");
      setAttr(hh, "aria-description", local ? "Local name for T3 group " + g : null);
    }
    if (fcs) { setStyle(box, "--t3f-sfs", fcs.fontSize); setStyle(box, "--t3f-sfw", fcs.fontWeight); setStyle(box, "--t3f-sfc", fcs.color); }
    box.classList.toggle("folded", isFolded(g));
    {
      const hh = box.querySelector(".t3f-hh"), inSec = S.home.filter((h) => h.group === g && !away.has(h.id));
      let tail = hh.querySelector(".t3f-tail");
      if (isFolded(g) && inSec.length) {
        const ks = inSec.map(homeKind);
        const agg = worstKind(ks), progress = progressOf(ks);
        if (!tail) { tail = document.createElement("span"); tail.className = "t3f-tail"; hh.insertBefore(tail, hh.querySelector(".hcv")); }
        const said = progress ? progress.said : agg ? ATTN[agg][1] : "";
        tail.innerHTML = (agg ? `<span class="size-1.5 shrink-0 rounded-full ${ATTN[agg][0]}" aria-hidden="true"></span>` : "")
          + (said ? `<span class="sr-only">, ${said}, </span>` : "")
          + (progress ? `<span class="t3f-prog text-xs text-sidebar-muted-foreground" aria-hidden="true">${progress.text}</span>` : "")
          + `<span class="t3f-cnt text-xs tabular-nums text-sidebar-muted-foreground">${inSec.length}</span>`;
      } else if (tail) tail.remove();
    }
  }
  function sectionTree(g, box, away, isOpen) {
    const members = S.home.filter((h) => h.group === g && !away.has(h.id)), ids = new Set(members.map((h) => h.id));
    const kidsOf = new Map(), top = [];
    for (const h of members) { if (h.parent && ids.has(h.parent) && h.parent !== h.id) { if (!kidsOf.has(h.parent)) kidsOf.set(h.parent, []); kidsOf.get(h.parent).push(h); } else top.push(h); }
    const out = [], seen = new Set();
    const count = (id) => (kidsOf.get(id) || []).reduce((n, k) => n + 1 + count(k.id), 0);
    const forksUnder = (id) => (kidsOf.get(id) || []).flatMap((k) => [k, ...forksUnder(k.id)]);
    const put = (h, d, chain, last) => {
      if (seen.has(h.id)) return; seen.add(h.id);
      const ks = kidsOf.get(h.id) || [];
      out.push({ h, d: Math.min(d, MAX), chain, last, kids: ks.length ? count(h.id) : 0, shut: ks.length > 0 && shut.has(h.id) });
      if (!shut.has(h.id)) ks.forEach((k, i) => put(k, d + 1, d ? chain.concat(!last) : [], i === ks.length - 1));
    };
    const want = Array.isArray(savedFor(rowOrder, g)) ? savedFor(rowOrder, g) : [];
    const pos = (h) => { let i = want.indexOf(h.id); if (i < 0 && h.parent) { i = want.indexOf(h.parent); if (i >= 0) i += 0.5; } return i < 0 ? 1e6 : i; };
    top.sort((a, b) => pos(a) - pos(b));
    box._tops = top.map((h) => h.id);
    const openTop = (() => { let x = members.find(isOpen); for (let n = 0; x && x.parent && ids.has(x.parent) && x.parent !== x.id && n < 50; n++) x = members.find((m) => m.id === x.parent); return x ? x.id : null; })();
    const beyond = top.slice(S.MORE_LIMIT), hiddenTops = beyond.filter((h) => h.id !== openTop), expanded = showMore.has(g);
    box._cut = !(expanded || !hiddenTops.length);
    box._openBeyond = box._cut && beyond.some((h) => h.id === openTop) ? openTop : null;
    (expanded || !hiddenTops.length ? top : [...top.slice(0, S.MORE_LIMIT), ...beyond.filter((h) => h.id === openTop)]).forEach((h) => put(h, 0, [], false));
    return { out, forksUnder, hiddenTops, expanded };
  }
  function drawMore(g, box, hiddenTops, expanded, markOf, forksUnder) {
    let mb = box.querySelector(".t3f-hmore");
    if (hiddenTops.length) {
      if (!mb) { mb = document.createElement("div"); mb.className = "t3f-hmore"; box.append(mb); }
      const label = expanded ? "Show less" : `Show ${hiddenTops.length} more`;
      const had = mb.contains(document.activeElement);
      const b = document.createElement("button");
      b.type = "button"; b.className = `t3f-more ${MORE_CLS}`;
      b.textContent = label;
      b.setAttribute("aria-expanded", String(expanded));
      if (!expanded) { const mark = markOf(hiddenTops.flatMap((x) => [x, ...forksUnder(x.id)]), "Hidden chats"); if (mark) b.append(markEl(mark)); }
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        if (showMore.has(g)) showMore.delete(g); else showMore.add(g);
        S.homeSig = ""; drawHome();
      });
      mb.replaceChildren(b);
      if (had) b.focus({ preventScroll: true });
    } else if (mb) mb.remove();
  }
  function homeRow({ h, d, chain, last, kids, shut: folded }, states, isOpen, markOf, forksUnder) {
    const r = document.createElement("div");
    r.className = "t3f-hr group/sidebar-row" + (isOpen(h) ? " on" : "");
    r.setAttribute("role", "treeitem"); r.tabIndex = 0; r.setAttribute("data-id", h.id);
    r.setAttribute("aria-level", String(d + 1));
    if (isOpen(h)) r.setAttribute("aria-current", "page");
    if (kids) r.setAttribute("aria-expanded", folded ? "false" : "true");
    if (h.env) r.setAttribute("data-key", `${h.env}:${h.id}`);
    r.style.setProperty("--d", String(d));
    if (d) { r.setAttribute("data-d", ""); r._t3f = { d, chain, last }; }
    const t = document.createElement("span"); t.className = "t"; t.textContent = h.title;
    r.append(t);
    r.append(slotFor(h, states.get(h.id)));
    const toggle = () => {
      if (shut.has(h.id)) shut.delete(h.id); else shut.add(h.id);
      console.debug("__t3f-shut " + JSON.stringify([...shut]));
      S.homeSig = ""; drawHome(); queue();
    };
    const sideKey = (e) => kids > 0 && (e.key === "ArrowRight" || e.key === "ArrowLeft") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
    r.addEventListener("click", (e) => {
      const wk = e.target.closest && e.target.closest(".t3f-woke");
      if (wk) { e.stopPropagation(); dismissWoke(h); return; }
      if (!skipped(h.id)) openHome(h);
    });
    r.addEventListener("keydown", (e) => {
      if (e.target !== r) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openHome(h); }
      else if (e.key === "F2") { e.preventDefault(); startRename(h); }
      else if (sideKey(e)) { e.preventDefault(); e.stopPropagation(); if ((e.key === "ArrowRight") === folded) toggle(); }
    });
    r.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); menuFor(h, e); });
    r.addEventListener("dblclick", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.target.closest && e.target.closest("button, a, input"))) return;
      e.preventDefault(); startRename(h);
    });
    if (kids) {
      const label = `${folded ? "Show" : "Hide"} ${kids} ${kids === 1 ? "subchat" : "subchats"}`;
      const disc = document.createElement("button");
      disc.type = "button"; disc.className = "t3f-disc"; disc.title = label;
      disc.setAttribute("aria-label", label); disc.setAttribute("aria-expanded", folded ? "false" : "true");
      const cv = document.createElement("span"); cv.className = "cv" + (folded ? " shut" : ""); cv.setAttribute("aria-hidden", "true");
      r.classList.add("kids");
      if (folded) {
        const cn = document.createElement("span"); cn.textContent = String(kids); cn.setAttribute("aria-hidden", "true");
        cn.className = "cn"; disc.append(cn); r.classList.add("shut");
        const mark = markOf(forksUnder(h.id), "Hidden forks");
        if (mark) {
          r.insertBefore(markEl(mark), t.nextSibling);
          disc.title = label + ". " + mark.text;
          disc.setAttribute("aria-description", mark.text);
        }
      }
      disc.append(cv);
      disc.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); toggle(); });
      disc.addEventListener("dblclick", (e) => e.stopPropagation());
      disc.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") e.stopPropagation();
        else if (sideKey(e)) { e.preventDefault(); e.stopPropagation(); if ((e.key === "ArrowRight") === folded) toggle(); }
      });
      r.append(disc);
    }
    return r;
  }
  function placeSections(groups, anchorLi) {
    const sched = anchorLi.parentElement.querySelector(":scope > .t3s-sched");
    let next = sched && sched.parentElement === anchorLi.parentElement ? sched : anchorLi;
    for (const g of [...groups].reverse()) {
      const box = homeBoxes.get(g);
      if (!box.querySelector("input.t3-rename") && (box.nextElementSibling !== next || box.parentElement !== next.parentElement)) {
        const held = box.contains(document.activeElement) ? document.activeElement : null;
        next.parentElement.insertBefore(box, next);
        if (held?.isConnected && document.activeElement !== held) held.focus({ preventScroll: true });
      }
      next = box;
    }
  }
  function drawHomeLines() {
    const dpr = window.devicePixelRatio || 1;
    const lines = [...document.querySelectorAll(".t3f-hr[data-d]")].filter((r) => r._t3f).map((r) => [r, r.getBoundingClientRect().left]);
    for (const [r, lx] of lines) {
      const f = r._t3f;
      const x = (step) => Math.round((lx + 36 + 4 + (step - 1) * INDENT) * dpr) / dpr - lx;
      const bg = [], bp = [];
      f.chain.forEach((more, i) => { if (more && i + 1 < f.d) { bg.push("linear-gradient(var(--t3f-c),var(--t3f-c))"); bp.push(`${x(i + 1)}px 0`); } });
      if (!f.last) { bg.push("linear-gradient(var(--t3f-c),var(--t3f-c))"); bp.push(`${x(f.d)}px 0`); }
      setStyle(r, "--t3f-w", `${1 / dpr}px`); setStyle(r, "--t3f-c", COLOR); setStyle(r, "--t3f-ex", `${x(f.d)}px`);
      setStyle(r, "--t3f-bg", bg.length ? bg.join(",") : "none"); setStyle(r, "--t3f-bp", bp.length ? bp.join(",") : "0 0");
    }
  }
  function drawHome() {
    if (S.dragging || S.stopped) return;
    const first = document.querySelector('button[data-sidebar-row^="folder:"]'), anchorLi = first && first.closest("li");
    const drafts = S.openDrafts(), openKey = openNow(), isOpen = (h) => !!openKey && `${h.env}:${h.id}` === openKey;
    S.renderFolderDrafts(drafts, openKey);
    const groups = [...new Set(S.home.map((h) => h.group))];
    if (!anchorLi || !anchorLi.parentElement || !groups.length) { for (const b of homeBoxes.values()) dropBox(b); homeBoxes.clear(); S.homeSig = ""; return; }
    const rows = t3Rows();
    unanchor(false);
    if (homePress && Date.now() - homePress < 3000) { drawWanted = true; return; }
    if (S.renaming && !document.querySelector(".t3f-hr input")) S.renaming = null;
    if (S.renaming) return;
    watchRename(rows);
    if (S.renaming) return;
    const away = new Set(S.home.filter((h) => isShelved(h, rows) || S.idleForks.has(h.env + ":" + h.id)).map((h) => h.id));
    const states = new Map(S.home.filter((h) => !away.has(h.id)).map((h) => [h.id, stateOf(h, rows)]));
    const queued = new Map();
    for (const entry of queueEntries()) if (S.homeIds.has(entry.id)) queued.set(entry.id, entry);
    const homeKind = (h) => {
      const own = (states.get(h.id) || {}).kind;
      if (own) return own;
      const entry = queued.get(h.id);
      return entry && (!h.env || !entry.env || entry.env === h.env) ? entry.kind : null;
    };
    const markOf = (hidden, what) => familyMark(hidden.map(homeKind), hidden.some(isOpen), what);
    const fname = document.querySelector('button[data-sidebar-row^="folder:"] span.truncate'), fcs = fname && getComputedStyle(fname);
    const look = fcs ? [fcs.fontSize, fcs.fontWeight, fcs.color] : [];
    const sig = JSON.stringify([S.home, openKey, drafts, [...homeFolded], [...shut], homeNames, rowOrder, [...away], [...states.values()], [...queued.values()].map((entry) => [entry.id, entry.env, entry.kind]), look, [...showMore], Math.floor(Date.now() / 60000)]);
    if (sig !== S.homeSig) {
      S.homeSig = sig;
      for (const [g, b] of homeBoxes) if (!groups.includes(g)) { dropBox(b); homeBoxes.delete(g); }
      for (const g of groups) {
        let box = homeBoxes.get(g);
        if (!box) box = makeBox(g);
        drawHeading(g, box, fcs, away, homeKind);
        const { out, forksUnder, hiddenTops, expanded } = sectionTree(g, box, away, isOpen);
        drawMore(g, box, hiddenTops, expanded, markOf, forksUnder);
        const list = box.querySelector(".t3f-hrows");
        list.setAttribute("role", "tree"); list.setAttribute("aria-label", nameOf(g));
        const held = list.contains(document.activeElement) ? document.activeElement : null, heldRow = held && held.closest(".t3f-hr");
        const focusId = heldRow ? heldRow.getAttribute("data-id") : null;
        const heldDisc = !!(held && held !== heldRow && held.classList.contains("t3f-disc"));
        const heldLabel = held && held !== heldRow && !heldDisc && held.matches("button") ? held.getAttribute("aria-label") : null;
        list.replaceChildren(...out.map((x) => homeRow(x, states, isOpen, markOf, forksUnder)));
        const keys = groupKeys(g);
        S.renderDrafts(box, box.querySelector(".t3f-heading"), drafts.filter(d => d.groupId && keys.includes("id:" + d.groupId)), nameOf(g), openKey);
        if (focusId) {
          const again = [...list.children].find((x) => x.getAttribute("data-id") === focusId);
          const part = !again ? null : heldDisc ? again.querySelector(".t3f-disc") : heldLabel ? [...again.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === heldLabel) : null;
          (part || again || box.querySelector(".t3f-hh")).focus({ preventScroll: true });
        }
        if (S.tip && !S.tip.btn.isConnected) hideTip(true);
      }
    }
    placeSections(groups, anchorLi);
    drawHomeLines();
  }

  return { HOME_FOLD, nameOf, homeFolded, isFolded, homeBoxes, onHomeDown, onHomeUp, drawHome };
});
