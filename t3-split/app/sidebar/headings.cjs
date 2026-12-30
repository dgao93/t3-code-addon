"use strict";
const path = require("path");
const paths = require("../paths.cjs"), t3db = require("../../t3db.cjs");
const db = { prepare: (sql) => t3db.stmt(sql) };
const HIDE_FILE = paths.HIDDEN_PROJECTS;
let hideList = [], hideFailed = false;
const lists = { underList: [], nests: [] };
function readHidden(log) {
  try {
    const j = JSON.parse(require("fs").readFileSync(HIDE_FILE, "utf8").replace(/^﻿/, ""));
    const a = Array.isArray(j && j.hide) ? j.hide : [];
    hideList = a.map((x) => typeof x === "string" ? { name: x } : x).filter((x) => x && typeof x === "object")
      .map((x) => ({ name: typeof x.name === "string" ? x.name.trim() : "", id: typeof x.id === "string" ? x.id.trim() : "" }))
      .filter((x) => x.name || x.id);
    lists.underList = (Array.isArray(j && j.under) ? j.under : []).map((x) => x && typeof x.id === "string" ? x.id.trim() : "").filter(Boolean);
    if (hideFailed) { hideFailed = false; log("hidden projects read again"); }
  } catch (e) {
    if (e && e.code === "ENOENT") { hideList = []; lists.underList = []; }
    else if (!hideFailed) { hideFailed = true; log(`hidden projects not read, the last list stays: ${e && e.message || e}`); }
  }
  return hideList;
}
function readStrays(hidden, runs, quiet) {
  const byTitle = db.prepare("select project_id as id from projection_projects where deleted_at is null and archived_at is null and lower(title) = lower(?)");
  for (const x of hidden) if (!x.id && x.name) x.ids = byTitle.all(x.name).map((r) => r.id);
  const ids = hidden.flatMap((x) => x.id ? [x.id] : (x.ids || [])), out = new Set();
  if (!ids.length) return out;
  const skip = new Set(runs || []);
  const rows = db.prepare(`select thread_id as id, json_extract(payload_json, '$.projectId') as p, json_extract(payload_json, '$.group.name') as g
    from orchestration_v2_projection_threads where deleted_at is null and archived_at is null
      and coalesce(json_extract(payload_json, '$.settledOverride'), '') <> 'settled'
      and coalesce(json_extract(payload_json, '$.lineage.relationshipToParent'), '') <> 'subagent'
      and json_extract(payload_json, '$.projectId') in (${ids.map(() => "?").join(",")})`).all(...ids);
  for (const r of rows) if (!skip.has(r.id) && !quiet.has(r.id) && !t3db.isSection(r.g)) out.add(r.p);
  return out;
}
function readRunOnly(runs, quiet) {
  const set = new Set(runs || []);
  if (!set.size) return [];
  const rows = db.prepare(`select json_extract(payload_json, '$.projectId') as p, thread_id as id, json_extract(payload_json, '$.group.name') as g
    from orchestration_v2_projection_threads where deleted_at is null and archived_at is null and json_extract(payload_json, '$.projectId') is not null
      and coalesce(json_extract(payload_json, '$.settledOverride'), '') <> 'settled'
      and coalesce(json_extract(payload_json, '$.lineage.relationshipToParent'), '') <> 'subagent'`).all();
  const by = new Map();
  for (const r of rows) {
    if (t3db.isSection(r.g) || quiet.has(r.id)) continue;
    const e = by.get(r.p) || { runs: 0, other: 0 };
    if (set.has(r.id)) e.runs++; else e.other++;
    by.set(r.p, e);
  }
  const out = [];
  for (const t of db.prepare("select project_id as id, title from projection_projects where deleted_at is null and archived_at is null").all()) {
    const e = by.get(t.id);
    if (e && e.runs && !e.other) out.push({ name: t.title || "", id: t.id, auto: true,
      members: rows.filter(row => row.p === t.id && set.has(row.id)).map(row => row.id).sort() });
  }
  return out;
}
function readNests() {
  if (!lists.underList.length) return lists.nests = [];
  const rows = db.prepare("select project_id as id, workspace_root as root from projection_projects where deleted_at is null and archived_at is null and workspace_root is not null").all()
    .map((p) => ({ id: p.id, dir: path.resolve(p.root).toLowerCase() }));
  const out = [];
  for (const under of lists.underList) {
    const top = rows.find((p) => p.id === under);
    if (top) for (const p of rows) if (p.id !== under && !lists.underList.includes(p.id) && path.dirname(p.dir) === top.dir) out.push({ id: p.id, under });
  }
  return lists.nests = out.sort((a, b) => a.id < b.id ? -1 : 1);
}
module.exports = { readHidden, readStrays, readRunOnly, readNests, lists };
