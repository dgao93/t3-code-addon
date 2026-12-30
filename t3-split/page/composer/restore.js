
part("composer/restore", (use) => ({ api, keep, formSelector, modeProps }) => {
  const t3 = use("t3"), { findProps } = t3;
  keep(() => { delete api.restoreHasChat; });
  api.restoreHasChat = (env, id) => {
    const key = env + ":" + id;
    for (const row of document.querySelectorAll("li[data-thread-item]"))
      if (row.dataset.threadItem === key) return true;
    let sawRecords = false;
    const matches = t => t?.id === id && t.environmentId === env && !t.archivedAt && !t.deletedAt;
    const found = t3.everywhere(document.querySelector(formSelector) || document.body, (fiber) => {
      for (const cells of t3.cells(fiber)) for (const value of cells) {
        if (value instanceof Map && matches(value.get(key))) return true;
        if (Array.isArray(value) && value[0]?.environmentId && value[0]?.id) {
          if (value.some(matches)) return true;
          if ("settledOverride" in value[0]) sawRecords = true;
        }
      }
    });
    if (found) return true;
    return sawRecords ? false : null;
  };
  const ATTACHED = 'img:not(.t3s-meter *, .t3s-favorite-icon *, [data-chat-composer-footer-controls] *),video,[data-attachment-id],[data-slot="attachment"],[data-lexical-decorator]';
  keep(() => { delete api.restoreStatus; });
  api.restoreStatus = (env, id) => {
    const form = document.querySelector(formSelector);
    const editor = form?.querySelector('[contenteditable="true"],textarea:not(.xterm-helper-textarea)');
    if (!form || !editor) return "loading";
    const props = modeProps(form);
    if (props?.routeKind === "server" && props.routeThreadRef?.threadId) {
      const ref = props.routeThreadRef;
      return ref.environmentId === env && ref.threadId === id ? "matched" : "loading";
    }
    if (props?.draftId || location.hash.startsWith("#/draft/")) {
      const content = (editor.value || editor.textContent || "").replace(/[\s\u200B]/g, "");
      return content || form.querySelector(ATTACHED) ? "edited" : "blank";
    }
    const selected = document.querySelector('li[data-thread-item] [aria-current="page"]');
    const active = selected?.closest("li[data-thread-item]")?.dataset.threadItem;
    return !active ? "unknown" : active === env + ":" + id ? "matched" : "loading";
  };
  keep(() => { delete api.archiveDraftStatus; });
  api.archiveDraftStatus = (id, options) => {
    const form = document.querySelector(formSelector);
    const props = form && modeProps(form);
    if (props?.routeKind !== "draft" || props.draftId !== id) return "loading";
    const box = form.querySelector('[contenteditable="true"],textarea:not(.xterm-helper-textarea)');
    if (!box) return "loading";
    const content = box.value || box.textContent || "";
    if ((options?.startup ? content.replace(/[\s\u200B]/g, "") : content).length ||
        form.querySelector(ATTACHED) ||
        findProps(form, p => (p.attachmentDraftTarget && (p.files?.length || p.images?.length ||
          p.videos?.length || p.preparingImages?.length)) || (p.attachments?.length && p.onRemove)))
      return "edited";
    return "blank";
  };
});
