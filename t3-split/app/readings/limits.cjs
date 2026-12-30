"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { dbLog, dbError, statements } = require("./database.cjs");
const { logDir, scanLog, readSnapshot } = require("./files.cjs");
const { readFavoriteOrder, readFavorites } = require("./favorites.cjs");
const { readProviders, setUp, weekFromT3 } = require("./providers.cjs");
const { readSettings, isOn } = require("../settings.cjs");

const usageFile = path.join(os.homedir(), ".startup-helpers", "t3-usage-bar", "usage.json");
const codexLimitEvent = /"method":"account\/rateLimits\/updated"/;
let claudeUsage = null;
const CODEX_REFRESH_MS = 5 * 60 * 1000;
let lastCodexWeek = null;
let nextAccountRead = 0;
let stopAccountRead = null;

function codexWeek(limits, measuredAt) {
  if (!limits || (limits.limitId && limits.limitId !== "codex")) return null;
  for (const w of [limits.primary, limits.secondary]) {
    if (w?.windowDurationMins !== 10080 || !Number.isFinite(w.usedPercent) ||
        w.usedPercent < 0 || !Number.isFinite(w.resetsAt)) continue;
    const resetsAt = w.resetsAt * 1000;
    if (resetsAt > measuredAt && resetsAt <= measuredAt + 8 * 86400000)
      return { usedPercent: Math.min(100, w.usedPercent), resetsAt, measuredAt };
  }
  return null;
}

function rememberCodexWeek(week, now) {
  if (liveLimit(week, now) && (!lastCodexWeek || week.measuredAt >= lastCodexWeek.measuredAt))
    lastCodexWeek = week;
}

function mergeCodexLimits(state, row) {
  const { direction, payload } = row.event ?? {};
  if (row.provider !== "codex" || direction !== "incoming" || payload?.method !== "account/rateLimits/updated") return;
  const limits = payload.params?.rateLimits;
  if (limits?.limitId && limits.limitId !== "codex") return;
  const now = Date.now();
  const at = Number.isFinite(payload.emittedAtMs) ? Math.min(payload.emittedAtMs, now) : now;
  const week = codexWeek(limits, at);
  if (week && (!state.week || at >= state.week.measuredAt)) state.week = week;
  state.needsRead = !week;
}

function codexUsage(now, installed) {
  const notice = scanLog(path.join(logDir, "events._global.log"), codexLimitEvent, mergeCodexLimits, () => ({}));
  if (!liveLimit(lastCodexWeek, now)) lastCodexWeek = null;
  rememberCodexWeek(notice?.week, now);
  if (installed && (notice?.needsRead || !liveLimit(notice?.week, now)))
    refreshCodexWeek(now);
  if (!lastCodexWeek) {
    const t3 = installed && weekFromT3("codex", now)?.week;
    return t3 ? { week: t3.used, reset: t3.reset, measuredAt: t3.read } : installed ? { week: null, reset: null } : null;
  }
  return { week: lastCodexWeek.usedPercent, reset: lastCodexWeek.resetsAt, measuredAt: lastCodexWeek.measuredAt };
}

function refreshCodexWeek(now) {
  if (now < nextAccountRead) return;
  nextAccountRead = now + CODEX_REFRESH_MS;
  const tools = path.join(os.homedir(), ".t3", "tools", "codex");
  let executable;
  try {
    executable = fs.readdirSync(tools)
      .filter(version => /^\d+\.\d+\.\d+$/.test(version))
      .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
      .map(version => path.join(tools, version, "bin", "codex.exe"))
      .find(file => fs.existsSync(file));
  } catch { return; }
  if (!executable) return;

  let child;
  try {
    child = spawn(executable, ["app-server"], { cwd: os.homedir(), windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  } catch { return; }
  const lines = createInterface({ input: child.stdout });
  const timeout = setTimeout(() => child.kill(), 12000);
  const send = message => child.stdin.write(JSON.stringify(message) + "\n");
  const stopThis = stopAccountRead = () => { clearTimeout(timeout); child.kill(); };
  const over = () => { clearTimeout(timeout); if (stopAccountRead === stopThis) stopAccountRead = null; };
  child.stdin.on("error", () => {});
  child.on("error", over);
  child.on("close", () => {
    over();
    lines.close();
  });
  lines.on("line", line => {
    let response;
    try { response = JSON.parse(line); } catch { return; }
    if (response?.id === 1 && response.result) {
      send({ method: "initialized" });
      send({ id: 2, method: "account/rateLimits/read" });
    } else if (response?.id === 2) {
      const result = response.result;
      if (result && !response.error) {
        const week = codexWeek(result.rateLimitsByLimitId?.codex, now) ?? codexWeek(result.rateLimits, now);
        rememberCodexWeek(week, Date.now());
      }
      child.stdin.end();
    }
  });
  send({ id: 1, method: "initialize", params: { clientInfo: { name: "t3-context-meter", version: "1.0" } } });
}

const agLimitsFile = path.join(os.homedir(), ".t3", "caches", "antigravity.json");
const AG_SPAN = { "5h": 5 * 3600000, weekly: 7 * 86400000 };
const AG_RUNS_PERIOD = 60 * 1000;
const AG_LOST_AFTER = 30 * 60 * 1000;
let agReading = null, agRan = null, agRanKnown = false, agRunsNext = 0, agLostAt = 0, agLostSaid = false;
function agRead() {
  const limits = readSnapshot(agLimitsFile, v => v?.driver === "antigravity")?.usageLimits;
  const measuredAt = Date.parse(limits?.checkedAt);
  const find = (group, span) => {
    const w = (Array.isArray(limits?.windows) ? limits.windows : []).find(x => x?.id === `${group}-${span}`);
    if (!w || !Number.isFinite(w.usedPercent) || w.usedPercent < 0) return null;
    const resetsAt = Date.parse(w.resetsAt);
    return { used: Math.min(100, w.usedPercent), resetsAt: Number.isFinite(resetsAt) ? resetsAt : null, span: AG_SPAN[span] };
  };
  const group = id => ({ week: find(id, "weekly"), fiveHour: find(id, "5h") });
  const gemini = group("gemini");
  if (Number.isFinite(measuredAt) && (gemini.week || gemini.fiveHour)) agReading = { measuredAt, ...gemini, others: group("3p") };
  return limits?.unavailable;
}
function agRanSince(at, now) {
  try {
    const q = statements();
    if (!q?.agRunning || !q.agLatest) agRanKnown = false;
    else if (q.agRunning.get()) { agRan = now; agRanKnown = true; }
    else if (now >= agRunsNext || !agRanKnown) {
      agRan = Math.max(agRan ?? 0, Date.parse(q.agLatest.get()?.at) || 0);
      agRunsNext = now + AG_RUNS_PERIOD;
      agRanKnown = true;
    }
  } catch (error) { agRanKnown = false; dbError(error); }
  return !agRanKnown || agRan === null || agRan > at;
}
function antigravityLimits(now) {
  const failed = agRead(), c = agReading;
  const ran = agRanSince(c?.measuredAt ?? 0, now);
  const show = (l, unsure = ran) => {
    if (!l) return { used: null, reset: null, wasReset: null };
    const over = l.resetsAt === null ? now - c.measuredAt > l.span : l.resetsAt <= now;
    const used = over ? 0 : l.used;
    return { used: used === 0 && unsure ? null : used, reset: over ? null : l.resetsAt, wasReset: over && l.used > 0 ? l.resetsAt ?? true : null };
  };
  const week = show(c?.week), five = show(c?.fiveHour);
  const lost = agRan > 0 && ran && (week.used === null || five.used === null);
  agLostAt = lost ? agLostAt || now : 0;
  if (lost && !agLostSaid && now - agLostAt >= AG_LOST_AFTER) {
    agLostSaid = true;
    dbLog(`PROBLEM: Gemini usage is not known. ${failed?.message ? `T3 says: ${String(failed.message).slice(0, 160)}` : c ? "T3 has not read it since the last Gemini reply" : "T3 has no reading"}`);
  }
  if (!lost && agLostSaid) { agLostSaid = false; dbLog("Gemini usage read again"); }
  if (!c) return { week: null, fiveHour: null, reset: null };
  const both = [["week", week.reset], ["fiveHour", five.reset]];
  if (five.used > week.used) both.reverse();
  const [resetKind, reset] = both.find(([, at]) => at !== null) ?? [null, null];
  return { week: week.used, fiveHour: five.used, reset, resetKind, weekReset: week.reset, fiveReset: five.reset,
    weekWasReset: week.wasReset, fiveWasReset: five.wasReset, measuredAt: c.measuredAt,
    others: { week: show(c.others.week, false).used, fiveHour: show(c.others.fiveHour, false).used } };
}

function liveLimit(limit, now) {
  return Number.isFinite(limit?.usedPercent) && Number.isFinite(limit.resetsAt) && limit.resetsAt > now;
}

let installedAt = 0, installed = { codex: true, antigravity: true };
function providersInstalled(now) {
  if (now - installedAt < 60000) return installed;
  installedAt = now;
  const t3 = path.join(os.homedir(), ".t3");
  const has = (...parts) => { try { return fs.readdirSync(path.join(t3, ...parts)).length > 0; } catch (e) { return e.code !== "ENOENT"; } };
  installed = {
    codex: has("tools", "codex"),
    antigravity: has("tools", "antigravity-acp") || has("userdata", "providers", "antigravity"),
  };
  return installed;
}

const OWN = { claudeAgent: "Claude", codex: "GPT", antigravity: "Antigravity" };
function others(now, wanted) {
  const all = readProviders(now), on = all.filter((p) => p.on), out = {};
  if (!on.length) return out;
  const more = on.filter((p) => !OWN[p.driver] && p.windows.length);
  out.ais = [...new Map([...on.filter((p) => OWN[p.driver]).map((p) => [p.driver, OWN[p.driver]]), ...more.map((p) => [p.driver, p.name])])];
  out.drivers = Object.fromEntries(on.map((p) => [p.id, [p.driver, p.name]]));
  out.more = more.filter((p) => wanted(p.driver)).map((p) => ({ name: p.name, windows: p.windows }));
  return out;
}

function readLimits() {
  claudeUsage = readSnapshot(usageFile, v => v && typeof v === "object" && !Array.isArray(v));
  const now = Date.now();
  const limits = claudeUsage?.limits;
  const week = liveLimit(limits?.week, now) && limits.week.measuredAt <= now &&
    now - limits.week.measuredAt < 6 * 3600000 ? limits.week : null;
  const fable = week && liveLimit(limits.fable, now) && limits.fable.measuredAt <= now && now - limits.fable.measuredAt < 6 * 3600000 ? limits.fable : null;
  const limiting = fable && fable.usedPercent > week.usedPercent ? fable : week;
  const was = providersInstalled(now), bar = isOn("usageBar"), wanted = (driver) => bar && isOn(`usage.${driver}`);
  const has = { codex: setUp("codex", now) ?? was.codex, antigravity: (setUp("antigravity", now) ?? was.antigravity) && wanted("antigravity") };
  const codex = wanted("codex") ? codexUsage(now, has.codex) : null;
  const t3 = week ? null : weekFromT3("claudeAgent", now);
  const claude = week || !t3 ? { week: week?.usedPercent, fable: fable?.usedPercent, ...(fable?.label && { second: String(fable.label).slice(0, 40) }), reset: limiting?.resetsAt ?? null }
    : { week: t3.week.used, fable: t3.second?.used, second: t3.second?.label, reset: (t3.second?.used > t3.week.used ? t3.second : t3.week).reset };
  let antigravity = has.antigravity ? { week: null, reset: null } : null;
  if (has.antigravity) { try { antigravity = antigravityLimits(now); } catch {} }
  return {
    claude: setUp("claudeAgent", now) === false || !wanted("claudeAgent") ? null : claude,
    codex,
    antigravity,
    ...others(now, wanted),
    options: readSettings(),
    favorites: readFavorites(),
    favoriteOrder: readFavoriteOrder(),
  };
}
function endAccountRead() { if (stopAccountRead) stopAccountRead(); }

module.exports = { readLimits, endAccountRead };
