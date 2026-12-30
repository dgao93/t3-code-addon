
part("composer/paste", (use) => ({ listen, formSelector }) => {
  function paste(event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest(formSelector)) return;
    const data = event.clipboardData;
    const files = Array.from(data?.files ?? []);
    if (!files.length || files.some(file => !file.type.startsWith("image/"))) return;
    const bypass = () => target.dispatchEvent(new Event("t3:paste-as-text", { bubbles: true }));
    if (!data.getData("text/plain")) {
      bypass();
      return;
    }
    const images = new DataTransfer();
    for (const file of files) images.items.add(file);
    const imagePaste = new ClipboardEvent("paste", { clipboardData: images, bubbles: true, cancelable: true });
    const html = data.getData("text/html");
    const body = html && new DOMParser().parseFromString(html, "text/html").body;
    if (body && body.querySelector("img") && !body.textContent.trim()) {
      if (target.dispatchEvent(imagePaste)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (!body || !body.querySelector("img")) {
      return;
    } else {
      bypass();
      queueMicrotask(() => { if (target.isConnected) target.dispatchEvent(imagePaste); });
    }
  }
  listen(window, "paste", paste, true);
});
