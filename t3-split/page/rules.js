
part("rules", () => ({
  isSection: (name) => typeof name === "string" && /^[A-Z][A-Z0-9 &.-]*$/.test(name.trim()),
  CLEAR_SOON: 50, CLEAR_NOW: 85,
  BUSY: ["preparing", "starting", "running"], OPEN: ["queued", "pending", "preparing", "starting", "running", "waiting"],
  needs: (kind) => ["approval", "input", "request"].includes(kind),
}));
