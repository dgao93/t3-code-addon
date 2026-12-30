
"use strict";
const path = require("path"), os = require("os");

const FILE = path.join(os.homedir(), ".t3", "userdata", "statev2.sqlite");
const BUSY_MS = 100;
let db = null, stmts = new Map(), disposed = false, opened = 0;

function open() {
  if (db) return db;
  if (disposed) throw new Error("this copy of t3db.cjs was disposed at a reload");
  const { DatabaseSync } = require("node:sqlite");
  let d;
  try { d = new DatabaseSync(FILE, { readOnly: true, timeout: BUSY_MS }); }
  catch (e) {
    if (!/timeout/i.test(String(e && e.message))) throw e;
    d = new DatabaseSync(FILE, { readOnly: true });
  }
  try { d.exec(`PRAGMA busy_timeout = ${BUSY_MS}`); } catch {}
  db = d;
  opened++;
  stmts = new Map();
  return db;
}
function close() {
  stmts = new Map();
  try { if (db) db.close(); } catch {}
  db = null;
}
function stmt(sql) {
  open();
  let s = stmts.get(sql);
  if (!s) { s = db.prepare(sql); stmts.set(sql, s); }
  return s;
}
function use(fn) {
  try { return fn({ all: (sql, ...a) => stmt(sql).all(...a), get: (sql, ...a) => stmt(sql).get(...a), stmt }); }
  catch (e) { close(); throw e; }
}
const rules = require("./app/rules.cjs");
const list = (words) => `(${words.map((w) => `'${w}'`).join(", ")})`, BUSY = list(rules.BUSY), OPEN = list(rules.OPEN);
const background = (ids, ownRun = null) => `(exists (select 1 from orchestration_v2_projection_provider_threads bp
      join orchestration_v2_projection_threads bt on bt.thread_id = bp.thread_id
      where bp.thread_id in (${ids}) and (bt.active_provider_thread_id is null or bp.provider_thread_id = bt.active_provider_thread_id)
        and json_array_length(json_extract(bp.payload_json, '$.pendingBackgroundTasks')) > 0)
    or exists (select 1 from orchestration_v2_projection_turn_items bi
      left join orchestration_v2_projection_runs br on br.run_id = bi.run_id
      where bi.thread_id in (${ids}) and bi.type in ('command_execution', 'dynamic_tool', 'subagent')
        and bi.status in ('pending', 'running', 'waiting')
        and not (bi.type = 'dynamic_tool' and coalesce(json_extract(bi.payload_json, '$.input.persistent'), 0) = 1)
        and (br.status is null or br.status <> 'rolled_back')${ownRun ? ` and (${ownRun} is null or bi.run_id is not ${ownRun})` : ""}))`;
const asks = (ids) => `(exists (select 1 from orchestration_v2_projection_runtime_requests aq where aq.thread_id in (${ids}) and aq.status = 'pending')
    or exists (select 1 from orchestration_v2_projection_threads at where at.thread_id in (${ids}) and json_extract(at.payload_json, '$.pendingSubagentRequest') is not null))`;
const workers = (ids) => `exists (select 1 from orchestration_v2_projection_subagents ws where ws.thread_id in (${ids}) and ws.status in ${OPEN})`;
const running = (ids) => `exists (select 1 from orchestration_v2_projection_runs rr where rr.thread_id in (${ids}) and rr.status in ${OPEN})`;
const unfinished = (ids) => `(${running(ids)} or ${workers(ids)} or ${asks(ids)} or ${background(ids)})`;
const sql = { BUSY, OPEN, background, asks, workers, running, unfinished };
const { isSection } = rules;

let env = null;
function localEnv() {
  if (!env) { try { env = require("fs").readFileSync(path.join(path.dirname(FILE), "environment-id"), "utf8").trim() || null; } catch {} }
  return env;
}
const all = (sql, ...a) => use((q) => q.all(sql, ...a));
const get = (sql, ...a) => use((q) => q.get(sql, ...a));
const version = () => `${get("PRAGMA data_version").data_version} of ${opened}`;
function dispose() { disposed = true; close(); }
module.exports = { FILE, BUSY_MS, sql, isSection, localEnv, open, close, dispose, stmt, use, all, get, version, isOpen: () => !!db, isBusy: (e) => /SQLITE_BUSY|database is locked/i.test(String(e && (e.code || "") + " " + (e.message || e))) };
