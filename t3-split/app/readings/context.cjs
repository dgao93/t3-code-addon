"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { dbError, statements } = require("./database.cjs");
const { logDir, scanLog } = require("./files.cjs");

const contextEvent = /"method":"(?:turn\/start|thread\/(?:start|resume|tokenUsage\/updated)|session\/prompt)"|"type":"(?:query\.open|prompt\.offer|assistant|result)"/;

function mergeContext(history, row, at) {
  if (row.event?.provider === "antigravity" || row.provider === "antigravity") {
    if (row.event?.payload?.method === "session/prompt") history.active = "antigravity";
    return;
  }
  const { direction, payload } = row.event ?? {};
  if (!payload) return;

  if (row.provider === "codex") {
    const { method, params } = payload;
    if (direction === "outgoing" && ["thread/start", "thread/resume", "turn/start"].includes(method)) {
      const id = params?.threadId;
      if (history.active !== "codex" || method === "thread/start" ||
          (id && history.codexThreadId && id !== history.codexThreadId)) {
        history.codexThreadId = null;
        history.awaitingUsage = true;
      }
      history.active = "codex";
      history.codexThreadId = id ?? history.codexThreadId;
    } else if (direction === "incoming" && method === "thread/tokenUsage/updated" &&
        (!history.active || history.active === "codex") &&
        (!history.codexThreadId || params?.threadId === history.codexThreadId)) {
      const { last, modelContextWindow: win } = params?.tokenUsage ?? {};
      history.active = "codex";
      history.codexThreadId = params?.threadId ?? history.codexThreadId;
      if (Number.isFinite(last?.totalTokens) && win > 0) {
        history.codex = { used: last.totalTokens, win, at };
        history.awaitingUsage = false;
      }
    }
  } else if (row.provider === "claudeAgent") {
    if (direction === "outgoing" && ["query.open", "prompt.offer"].includes(payload.type)) {
      if (history.active !== "claude") history.awaitingUsage = true;
      history.active = "claude";
    } else if (direction === "incoming" && payload.type === "result") {
      for (const [model, info] of Object.entries(payload.modelUsage ?? {})) {
        if (info?.contextWindow > 0) history.claudeWindows.set(model, info.contextWindow);
      }
    } else if (direction === "incoming" && payload.type === "assistant" &&
        (!history.active || history.active === "claude") && !payload.parent_tool_use_id && payload.message?.usage) {
      const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens } = payload.message.usage;
      const used = (input_tokens ?? 0) + (cache_creation_input_tokens ?? 0) + (cache_read_input_tokens ?? 0);
      history.claude = { used, model: payload.message.model, at };
      history.active = "claude";
      history.awaitingUsage = false;
    }
  }
}

function readAntigravity(threadId, cleared) {
  let row;
  try { row = statements()?.antigravity?.get({ id: threadId, cleared }); } catch (error) { dbError(error); return null; }
  if (!row) return null;
  let usage;
  try { usage = JSON.parse(row.payload)?.contextUsage; } catch { return null; }
  if (!Number.isFinite(usage?.usedTokens)) return null;
  return { used: usage.usedTokens, win: usage.maxTokens > 0 ? usage.maxTokens : 1048576, active: row.active };
}

const clears = new Map();
function lastClear(threadId) {
  try {
    const q = statements();
    if (q?.cleared) {
      const row = q.cleared.get({ id: threadId });
      clears.delete(threadId);
      clears.set(threadId, { ordinal: row?.ordinal ?? 0, at: Date.parse(row?.at) });
      if (clears.size > 200) clears.delete(clears.keys().next().value);
    }
  } catch (error) { dbError(error); }
  return clears.get(threadId) ?? { ordinal: 0, at: NaN };
}

const OWN = ["claudeAgent", "codex", "antigravity"];
function readOther(threadId, cleared) {
  try {
    const row = statements()?.current?.get(threadId);
    if (!row?.driver || OWN.includes(row.driver)) return null;
    const known = Number.isFinite(row.used) && row.win > 0 && !(row.first < cleared);
    return { driver: row.driver, ...(known && { used: row.used, win: row.win, last: false }) };
  } catch (error) { dbError(error); return null; }
}

function readContext(threadId) {
  if (!threadId) return {};
  const cleared = lastClear(threadId);
  const antigravity = readAntigravity(threadId, cleared.ordinal);
  const safe = threadId.replace(/[^A-Za-z0-9._-]/g, "-");
  let file = path.join(logDir, `events.${safe}.log`);
  if (safe.length > 80) {
    const suffix = require("node:crypto").createHash("sha256").update(threadId).digest("hex").slice(0, 16);
    const short = path.join(logDir, `events.${safe.slice(0,80)}-${suffix}.log`);
    if (fs.existsSync(short)) file = short;
  }
  const history = scanLog(file, contextEvent, mergeContext, () => ({ claudeWindows: new Map() })) ?? {};
  const { active, awaitingUsage, claudeWindows } = history;
  const current = (reading) => reading && !(reading.at < cleared.at) ? reading : undefined;
  const claude = current(history.claude), codex = current(history.codex);
  const agNow = antigravity?.active === "antigravity", other = readOther(threadId, cleared.ordinal);
  return {
    claude: claude && { used: claude.used, win: claudeWindows.get(claude.model) ?? 1000000, last: agNow || active !== "claude" || awaitingUsage },
    codex: codex && { used: codex.used, win: codex.win, last: agNow || active !== "codex" || awaitingUsage },
    antigravity: antigravity && { used: antigravity.used, win: antigravity.win, last: Boolean(antigravity.active) && !agNow },
    ...(other && { other }),
  };
}

module.exports = { readContext };
