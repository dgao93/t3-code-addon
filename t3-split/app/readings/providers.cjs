"use strict";
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { readSnapshot } = require("./files.cjs");
const folder = path.join(os.homedir(), ".t3", "caches"), RUNTIME = path.join(os.homedir(), ".t3", "userdata", "server-runtime.json");
const LOOK_MS = 5000, FRESH_MS = 6 * 3600000, SETTLE_MS = 2 * 60000;
let list = [], lookAt = 0;
function windowsOf(limits, now) {
  const read = Date.parse(limits?.checkedAt);
  if (!Array.isArray(limits?.windows) || !(now - read < FRESH_MS)) return [];
  return limits.windows.filter((w) => w && typeof w === "object" && Number.isFinite(w.usedPercent) && w.usedPercent >= 0).map((w) => {
    const reset = Date.parse(w.resetsAt), over = reset <= now;
    return { id: String(w.id ?? ""), label: String(w.label || w.kind || "Limit").slice(0, 40), minutes: Number(w.windowDurationMins) || 0,
      used: over ? null : Math.min(100, w.usedPercent), reset: Number.isFinite(reset) && !over ? reset : null, read };
  });
}
function readProviders(now = Date.now()) {
  if (now - lookAt < LOOK_MS && now >= lookAt) return list;
  lookAt = now;
  let files;
  try { files = fs.readdirSync(folder).filter((f) => f.endsWith(".json")).sort(); } catch (e) { if (e.code === "ENOENT") list = []; return list; }
  const start = Date.parse(readSnapshot(RUNTIME, (v) => !!v && typeof v === "object")?.startedAt), left = (p) => now - start > SETTLE_MS && Date.parse(p.checkedAt) < start - 60000;
  list = files.map((f) => readSnapshot(path.join(folder, f), (v) => v !== undefined))
    .filter((p) => p && typeof p.driver === "string" && typeof p.instanceId === "string" && typeof p.enabled === "boolean")
    .map((p) => ({ id: p.instanceId, driver: p.driver, name: String(p.displayName || p.driver).slice(0, 40), on: p.enabled && p.installed !== false && !left(p), windows: windowsOf(p.usageLimits, now) }));
  return list;
}
function setUp(driver, now) {
  const own = readProviders(now).filter((p) => p.driver === driver);
  return own.length ? own.some((p) => p.on) : readProviders(now).length ? false : null;
}
function weekFromT3(driver, now) {
  for (const p of readProviders(now)) {
    if (p.driver !== driver || !p.on) continue;
    const weekly = p.windows.filter((w) => w.minutes === 10080), week = driver === "claudeAgent" ? weekly.find((w) => w.id === "seven_day") : weekly[0];
    if (week && week.used !== null) return { week, second: weekly.find((w) => w !== week && w.used !== null) ?? null };
  }
  return null;
}
module.exports = { readProviders, setUp, weekFromT3 };
