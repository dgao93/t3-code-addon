"use strict";
const t3db = require("../../t3db.cjs");

let db = null, dbRetryAt = 0, queries = null, dbFailed = false, logFn = null;
let notesOff = false;
const noteLost = (error) => { if (!notesOff) { notesOff = true; dbLog(`PROBLEM: Clear and Update README are off, T3's records changed (${String(error && error.message || error).slice(0, 160)})`); } };
const DB_RETRY_MS = 2000;
const dbLog = (m) => { try { if (logFn) logFn(`composer: ${m}`); } catch {} };
function dbError(error) {
  if (!dbFailed) { dbFailed = true; dbLog(`T3's database not read (${String(error && error.message || error).slice(0, 160)}); a fresh connection is opened in 2 s`); }
  closeDb();
  dbRetryAt = Math.max(dbRetryAt, Date.now() + DB_RETRY_MS);
}
const schemaError = (error) => /no such (table|column|function)|syntax error/i.test(String(error && error.message || error));
function optionalFailed(error) {
  if (schemaError(error)) return true;
  dbError(error);
  return false;
}
function dbOk() { if (dbFailed) { dbFailed = false; dbLog("T3's database read again"); } }
function statements() {
  if (Date.now() < dbRetryAt) return null;
  let current;
  try { current = t3db.open(); } catch (error) { dbError(error); dbRetryAt = Date.now() + 30000; return null; }
  if (queries && db === current) return queries;
  queries = null;
  db = current;
  try {
    queries = {
      running: db.prepare(`
        SELECT 1 FROM orchestration_v2_projection_runs
        WHERE thread_id = ? AND status IN ${t3db.sql.BUSY}
        LIMIT 1
      `),
      background: null,
    };
  } catch (error) {
    dbError(error);
    if (schemaError(error)) dbRetryAt = Date.now() + 30000;
    return null;
  }
  try {
    queries.background = db.prepare(`
        WITH latest AS (
          SELECT status FROM orchestration_v2_projection_runs
          WHERE thread_id = :id AND status != 'rolled_back' ORDER BY ordinal DESC LIMIT 1
        )
        SELECT 1 WHERE
          NOT EXISTS (SELECT 1 FROM orchestration_v2_projection_runs
            WHERE thread_id = :id AND status IN ${t3db.sql.BUSY})
          AND (SELECT status FROM latest) IN ('cancelled', 'completed', 'failed', 'interrupted', 'waiting')
          AND ${t3db.sql.background("select :id")}
      `);
  } catch (error) {
    if (!optionalFailed(error)) return null;
    queries.background = null;
    noteLost(error);
  }
  try {
    queries.cleared = db.prepare(`
        SELECT b.ordinal, COALESCE(json_extract(b.payload_json, '$.startedAt'), b.completed_at, b.requested_at) AS at
        FROM orchestration_v2_projection_runs b
        WHERE b.thread_id = :id AND json_valid(b.payload_json) AND json_extract(b.payload_json, '$.freshContext') = 1
          AND b.status NOT IN ('queued', 'rolled_back')
          AND NOT (b.status = 'cancelled' AND json_extract(b.payload_json, '$.startedAt') IS NULL
            AND json_extract(b.payload_json, '$.restartContinuationOfRunId') IS NULL)
          AND CASE WHEN EXISTS (SELECT 1 FROM orchestration_v2_projection_turn_items i WHERE i.run_id = b.run_id AND i.type = 'user_message')
            THEN (SELECT json_extract(i.payload_json, '$.scheduledTaskId') FROM orchestration_v2_projection_turn_items i
              WHERE i.run_id = b.run_id AND i.type = 'user_message' ORDER BY i.ordinal LIMIT 1)
            ELSE (SELECT json_extract(i.payload_json, '$.scheduledTaskId') FROM orchestration_v2_projection_turn_items i
              WHERE i.thread_id = b.thread_id AND i.type = 'user_message' AND i.type IN ('user_message', 'assistant_message')
                AND json_valid(i.payload_json) AND json_extract(i.payload_json, '$.messageId') = json_extract(b.payload_json, '$.userMessageId')
              ORDER BY i.ordinal LIMIT 1) END IS NULL
        ORDER BY b.ordinal DESC LIMIT 1
      `);
  } catch (error) {
    if (!optionalFailed(error)) return null;
    queries.cleared = null;
  }
  try {
    queries.lastRun = db.prepare(`
        SELECT r.run_id AS id, r.status, r.completed_at AS ended, t.runtime_mode AS mode, t.interaction_mode AS interaction
        FROM orchestration_v2_projection_runs r JOIN orchestration_v2_projection_threads t ON t.thread_id = r.thread_id
        WHERE r.thread_id = ? AND r.status != 'rolled_back' ORDER BY r.ordinal DESC LIMIT 1
      `);
    queries.live = db.prepare(`
        SELECT 1 FROM orchestration_v2_projection_runs
        WHERE thread_id = ? AND status IN ${t3db.sql.OPEN} LIMIT 1
      `);
    queries.waits = db.prepare(`
        SELECT 1 WHERE ${t3db.sql.asks("select ?1")} OR ${t3db.sql.workers("select ?1")}
      `);
    queries.after = db.prepare(`
        SELECT json_extract(r.payload_json, '$.freshContext') AS fresh FROM orchestration_v2_projection_runs r
        WHERE r.thread_id = :id AND json_extract(r.payload_json, '$.userMessageId') = :message AND r.status NOT IN ('queued', 'rolled_back')
          AND json_extract(r.payload_json, '$.startedAt') IS NOT NULL ORDER BY r.ordinal DESC LIMIT 1
      `);
    queries.reply = db.prepare(`
        SELECT json_extract(payload_json, '$.text') AS text FROM orchestration_v2_projection_turn_items
        WHERE run_id = ? AND type = 'assistant_message' ORDER BY ordinal DESC LIMIT 1
      `);
  } catch (error) {
    if (!optionalFailed(error)) return null;
    queries.lastRun = null;
    noteLost(error);
  }
  try {
    queries.antigravity = db.prepare(`
        SELECT p.payload_json AS payload,
          (SELECT a.provider FROM orchestration_v2_projection_provider_threads a
            JOIN orchestration_v2_projection_threads t ON t.active_provider_thread_id = a.provider_thread_id
            WHERE t.thread_id = :id) AS active
        FROM orchestration_v2_projection_provider_threads p
        WHERE p.thread_id = :id AND p.provider = 'antigravity'
          AND json_extract(p.payload_json, '$.contextUsage.usedTokens') IS NOT NULL
          AND (:cleared = 0 OR p.first_run_ordinal >= :cleared)
        ORDER BY p.provider_thread_id = (SELECT active_provider_thread_id FROM orchestration_v2_projection_threads WHERE thread_id = :id) DESC,
          COALESCE(p.last_run_ordinal, -1) DESC, p.updated_at DESC LIMIT 1
      `);
  } catch (error) {
    if (!optionalFailed(error)) return null;
    queries.antigravity = null;
  }
  try {
    queries.current = db.prepare(`
        SELECT COALESCE(p.driver, p.provider) AS driver, p.first_run_ordinal AS first,
          json_extract(p.payload_json, '$.contextUsage.usedTokens') AS used, json_extract(p.payload_json, '$.contextUsage.maxTokens') AS win
        FROM orchestration_v2_projection_threads t
        JOIN orchestration_v2_projection_provider_threads p ON p.provider_thread_id = t.active_provider_thread_id
        WHERE t.thread_id = ?
      `);
  } catch (error) {
    if (!optionalFailed(error)) return null;
    queries.current = null;
  }
  try {
    queries.agRunning = db.prepare(`
        SELECT 1 FROM orchestration_v2_projection_runs
        WHERE status IN ('queued', 'preparing', 'starting', 'running', 'waiting')
          AND provider = 'antigravity' AND status IN ${t3db.sql.BUSY}
        LIMIT 1
      `);
    queries.agLatest = db.prepare(`SELECT max(completed_at) AS at FROM orchestration_v2_projection_runs WHERE provider = 'antigravity'`);
  } catch (error) {
    if (!optionalFailed(error)) return null;
    queries.agRunning = queries.agLatest = null;
  }
  return queries;
}
function closeDb() {
  if (db) t3db.close();
  db = null;
  queries = null;
}
function setLog(fn) { logFn = typeof fn === "function" ? fn : null; }

module.exports = { dbLog, dbError, dbOk, statements, closeDb, setLog };
