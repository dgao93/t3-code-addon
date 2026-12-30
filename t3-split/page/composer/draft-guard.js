
part("composer/draft-guard", (use) => ({ api, keep, listen, formSelector }) => {
  const { draftStore } = use("t3");
  function protectDraftSaves(store) {
    const persist = store?.persist;
    if (!persist?.hasHydrated?.() || typeof persist.setOptions !== "function") return null;
    const opts = persist.getOptions?.();
    if (opts?.name !== "t3code:composer-drafts:v1" || opts.version !== 9 ||
        typeof opts.partialize !== "function" || typeof opts.storage?.getItem !== "function") return null;
    const original = opts.partialize;
    const current = store.getState();
    if (!current?.draftsByThreadKey || !current.sendingDraftsByThreadKey ||
        original(current)?.capturedState !== current) return null;
    const read = () => {
      const envelope = opts.storage.getItem(opts.name);
      return envelope?.version === opts.version ? envelope.state?.draftsByThreadKey : null;
    };
    let last = current.draftsByThreadKey, lastOutgoing = last;
    const dirty = new Set(), filesPending = new Set(), imagesPending = new Set();
    const EXTRAS = { terminalContexts: [], previewAnnotations: [], reviewComments: [], threadContexts: [], environmentContexts: [], replyTo: null };
    const extrasPending = Object.fromEntries(Object.keys(EXTRAS).map((k) => [k, new Set()]));
    const pendingSets = [dirty, filesPending, imagesPending, ...Object.values(extrasPending)];
    const extraOf = (draft, k) => draft?.[k] ?? EXTRAS[k];
    const EMPTY = { prompt: "", files: [], images: [], persistedAttachments: [], ...EXTRAS };
    const same = (a,b) => a === b || JSON.stringify(a) === JSON.stringify(b);
    const list = (v) => Array.isArray(v) ? v : [];
    function fileFromDisk(file) {
      const {attachmentId,environmentId,...rest} = file;
      return {...rest,type:"file",file:null,...(attachmentId && environmentId ?
        {uploadedAttachmentId:attachmentId,uploadEnvironmentId:environmentId} : {})};
    }
    const comparableFiles = files => list(files).map(f => [f.id,f.name,f.mimeType,f.sizeBytes,f.source,
      f.uploadedAttachmentId ?? f.attachmentId,f.uploadEnvironmentId ?? f.environmentId]);
    function joinParts(mine, base, theirs) {
      const idOf = (x) => x?.contextId ?? x?.id, has = (l, x) => l.some((y) => idOf(y) === idOf(x));
      const own = (x) => mine.find((y) => idOf(y) === idOf(x));
      return [...theirs.filter((x) => own(x) || !has(base, x)).map((x) => own(x) ?? x), ...mine.filter((x) => !has(theirs, x) && !has(base, x))];
    }
    function reconcile(rows, saved) {
      for (const id of new Set(pendingSets.flatMap((set) => [...set]))) {
        const d = rows[id];
        const disk = saved?.[id];
        if (dirty.has(id) && d?.prompt === (disk?.prompt ?? "")) dirty.delete(id);
        if (filesPending.has(id) && same(comparableFiles(d?.files),comparableFiles(disk?.files))) filesPending.delete(id);
        if (imagesPending.has(id) && same(list(d?.persistedAttachments),list(disk?.attachments))) imagesPending.delete(id);
        for (const [k, set] of Object.entries(extrasPending)) if (set.has(id) && same(extraOf(d, k), extraOf(disk, k))) set.delete(id);
      }
      for (const [id, kept] of keptOnly) if (saved[id] && !Object.entries(kept.cleared).some(([k, v]) => same(saved[id][k], v))) kept.written = true;
    }
    const refToken = /\[[^\[\]\n]{0,512}\]\(t3-context:\/\/v1\/([a-z][a-z0-9-]*\/[a-z0-9_-]+)\)/gi;
    function onlyRefsChanged(prev,next) {
      const plain = text => text.replace(refToken,"").replace(/ {2,}/g," ").trim();
      const joined = text => text.replace(new RegExp(" ?"+refToken.source+" ?","gi"),"");
      return plain(prev) === plain(next) || joined(prev) === joined(next);
    }
    function combineTokens(text,source,previous,mine = null) {
      const tokens = str => new Map(Array.from(str.matchAll(refToken),m=>[m[1],m[0]]));
      const wanted = tokens(source), prior = tokens(previous), here = mine === null ? null : tokens(mine);
      const kept = new Set();
      let out = text.replace(new RegExp(" ?"+refToken.source,"gi"),(full,id)=>{
        if (prior.has(id) && !wanted.has(id)) return "";
        kept.add(id);
        return wanted.has(id) ? (full[0] === " " ? " " : "") + wanted.get(id) : full;
      });
      for (const [id,token] of wanted) {
        if (!kept.has(id) && !(here && prior.has(id) && !here.has(id))) out += (out && !/\s$/.test(out) ? " " : "") + token;
      }
      return out;
    }
    const SETTINGS = ["modelSelectionByProvider", "activeProvider", "modelSelectionExplicit", "runtimeMode", "interactionMode"];
    const keptOnly = new Map();
    const sent = (local, id) => local.sendingDraftsByThreadKey?.[id] || local.draftThreadsByThreadKey?.[id]?.promotedTo;
    const holds = (d) => !!d && (!!d.prompt?.trim() || !!d.files?.length || !!(d.images ?? d.attachments)?.length || Object.keys(EXTRAS).some((k) => !same(extraOf(d, k), EXTRAS[k])));
    function rowFromDisk(disk, cleared) {
      const row = { prompt: disk.prompt, images: list(disk.attachments), files: list(disk.files).map(fileFromDisk), nonPersistedImageIds: [], persistedAttachments: list(disk.attachments),
        ...Object.fromEntries(Object.keys(EXTRAS).map((k) => [k, extraOf(disk, k)])), modelSelectionByProvider: {}, activeProvider: null, runtimeMode: null, interactionMode: null };
      for (const k of SETTINGS) if (disk[k] !== undefined && !(k in cleared && same(cleared[k], disk[k]))) row[k] = disk[k];
      return row;
    }
    function mergeSnapshot(local) {
      const rows = local.draftsByThreadKey;
      const saved = read();
      if (!saved || !rows) return local;
      let merged = rows;
      for (const [id,row] of Object.entries(rows)) {
        const remote = saved[id], before = last[id] ?? (remote ? EMPTY : undefined);
        if (!row || typeof row.prompt !== "string" || sent(local, id) || row.movedFromDraftKey) continue;
        if (row === before) {
          if (lastOutgoing[id] && lastOutgoing[id] !== row) {
            if (merged === rows) merged = {...rows};
            merged[id] = lastOutgoing[id];
          }
          continue;
        }
        if (!before) {
          if (row.prompt) dirty.add(id);
          if (row.files?.length) filesPending.add(id);
          if (row.images?.length) imagesPending.add(id);
          for (const k of Object.keys(EXTRAS)) if (!same(extraOf(row, k), EXTRAS[k])) extrasPending[k].add(id);
          continue;
        }
        if (remote && (typeof remote.prompt !== "string" || !Array.isArray(remote.attachments))) continue;
        if (remote?.prompt === before.prompt) dirty.delete(id);
        const filesChanged = !same(list(before.files),list(row.files));
        const imagesChanged = !same(list(before.persistedAttachments),list(row.persistedAttachments)) ||
          !same(list(before.images),list(row.images));
        let refsChanged = filesChanged;
        for (const [k, set] of Object.entries(extrasPending)) if (!same(extraOf(before, k), extraOf(row, k))) { set.add(id); refsChanged = true; }
        const tokenOnly = refsChanged && row.prompt !== before.prompt &&
          (row.prompt.includes("](t3-context://v1/") || before.prompt.includes("](t3-context://v1/")) &&
          onlyRefsChanged(before.prompt,row.prompt);
        const edited = row.prompt !== before.prompt && !tokenOnly;
        if (edited) dirty.add(id);
        if (filesChanged) filesPending.add(id);
        if (imagesChanged) imagesPending.add(id);
        let next = row;
        if (!edited && !dirty.has(id) && (remote?.prompt ?? "") !== row.prompt) {
          const prompt = remote?.prompt ?? "";
          next = {...next,prompt:refsChanged ? combineTokens(prompt,row.prompt,before.prompt) : prompt};
        }
        if (Array.isArray(row.files) && (remote?.files == null || Array.isArray(remote.files)) &&
            (filesPending.has(id) ? !!remote : !row.files.some(f=>f.file && !f.source && !f.uploadedAttachmentId))) {
          const theirs = list(remote?.files).map(fileFromDisk);
          const files = filesPending.has(id) ? joinParts(row.files,list(before.files),theirs) : theirs;
          if (!same(comparableFiles(files),comparableFiles(row.files))) {
            next = {...next,files,prompt:combineTokens(next.prompt,remote?.prompt ?? "",before.prompt,row.prompt)};
          }
        }
        if (!imagesPending.has(id) && !row.nonPersistedImageIds?.length &&
            row.images?.length === row.persistedAttachments?.length &&
            !same(list(remote?.attachments),row.persistedAttachments)) {
          next = {...next,persistedAttachments:list(remote?.attachments),images:list(remote?.attachments)};
        }
        for (const [k, set] of Object.entries(extrasPending)) {
          const mine = extraOf(row, k), theirs = extraOf(remote, k);
          if (set.has(id) && !(remote && Array.isArray(mine) && Array.isArray(theirs))) continue;
          const kept = set.has(id) ? joinParts(mine, list(before[k]), theirs) : theirs;
          if (same(kept, mine)) continue;
          next = {...next,[k]:kept,prompt:combineTokens(next.prompt,remote?.prompt ?? "",before.prompt,row.prompt)};
        }
        if (next !== row) {
          if (merged === rows) merged = {...rows};
          merged[id] = next;
        }
      }
      for (const [id, before] of Object.entries(last)) {
        if (rows[id] || holds(before)) continue;
        keptOnly.set(id, { cleared: Object.fromEntries(SETTINGS.filter((k) => before[k] && !same(before[k], {})).map((k) => [k, before[k]])), row: null, written: false });
      }
      for (const [id, kept] of keptOnly) {
        if (rows[id] || sent(local, id) || (!kept.written && !(typeof saved[id]?.prompt === "string" && holds(saved[id])))) { keptOnly.delete(id); continue; }
        if (!kept.written) kept.row = rowFromDisk(saved[id], kept.cleared);
        if (merged === rows) merged = {...rows};
        merged[id] = kept.row;
      }
      last = rows;
      lastOutgoing = merged;
      for (const set of pendingSets)
        for (const id of set) if (!Object.hasOwn(rows,id)) set.delete(id);
      if (pendingSets.some((set) => set.size) || [...keptOnly.values()].some((kept) => !kept.written)) queueMicrotask(() => {
        if (!active || last !== rows) return;
        try { const committed = read(); if (committed) reconcile(merged,committed); } catch {}
      });
      return merged === rows ? local : {...local,draftsByThreadKey:merged};
    }
    let active = true;
    function partialize(state) {
      const native = original(state);
      if (!active || native?.capturedState !== state) return native;
      let resolved;
      return {...native,get capturedState() {
        if (!resolved) {
          try { resolved = mergeSnapshot(state); }
          catch { resolved = state; }
        }
        return resolved;
      }};
    }
    persist.setOptions({partialize});
    return () => {
      active = false;
      if (persist.getOptions()?.partialize === partialize) persist.setOptions({partialize:original});
    };
  }
  api.protectDraftSaves = protectDraftSaves;
  keep(() => { delete api.protectDraftSaves; });
  let saveOwner, releaseSaveGuard;
  keep(() => releaseSaveGuard?.());
  function bindDraftSaves(form) {
    if (!form || saveOwner === form) return;
    try {
      const store = draftStore(form);
      if (!store) return;
      if (releaseSaveGuard && store === releaseSaveGuard.store) { saveOwner = form; return; }
      releaseSaveGuard?.();
      releaseSaveGuard = protectDraftSaves(store);
      if (releaseSaveGuard) { releaseSaveGuard.store = store; saveOwner = form; }
    } catch { }
  }
  function bindBeforeEdit(event) {
    bindDraftSaves(event.target?.closest?.(formSelector));
  }
  for (const type of ["beforeinput","compositionstart","paste","drop"])
    listen(window,type,bindBeforeEdit,true);
  bindDraftSaves(document.querySelector(formSelector));
  return { bindDraftSaves };
});
