
"use strict";
const t3db = require("./t3db.cjs");

let ctx = null;
const log = (m) => ctx && ctx.log(m);
const alive = (wc) => wc && !wc.isDestroyed();

exports.mount = require("./app/pagebundle.cjs").part("remove-guard");

exports.css = `
.t3s-rmc{box-sizing:border-box;margin:6px 0 0;padding:10px 12px;border:1px solid rgba(239,68,68,.5);border-radius:10px;background:rgba(239,68,68,.08);text-align:left;font:400 13px/1.45 "Segoe UI",system-ui,sans-serif;color:var(--foreground,#EFEFEF);overflow-wrap:anywhere}
.t3s-rmc b{font-weight:600}
.t3s-rmc-s{margin-top:6px;color:var(--muted-foreground,#A8A8A8)}
.t3s-rmc ul{margin:4px 0 0;padding:0 0 0 18px;list-style:disc}
.t3s-rmc .t3s-rmc-tag{margin-left:6px;font-size:11px;color:var(--muted-foreground,#A8A8A8)}
.t3s-rmc.t3s-rmc-wait{border-color:rgba(255,255,255,.14);background:transparent;color:var(--muted-foreground,#A8A8A8)}
.t3s-rmc.t3s-rmc-err{font-weight:600}
button[data-t3s-rm-lock]{cursor:wait !important}
`;

const TITLE_RE = /^Remove (project|checkout) "([\s\S]*)"(?: and delete its (\d+) threads?)?\?$/;
function parseRemoval(title, lines) {
  const m = TITLE_RE.exec(String(title || "").trim());
  if (!m) return null;
  const out = { kind: m[1], label: m[2], t3Count: m[3] ? Number(m[3]) : null, path: null, groupCount: null };
  for (const l of Array.isArray(lines) ? lines : []) {
    const s = String(l).trim();
    let a;
    if ((a = /^Path: (.+)$/.exec(s))) out.path = a[1];
    else if ((a = /^This removes (\d+) grouped project entries\.$/.exec(s))) out.groupCount = Number(a[1]);
  }
  return out;
}
function countChats(info) {
  let r = null;
  for (let i = 0; i < 3; i++) {
    r = countOnce(info);
    if (r.ok || !t3db.isBusy(r.why)) return r;
  }
  return r;
}
function countOnce(info) {
  const fail = (why) => ({ ok: false, why });
  const p = parseRemoval(info && info.title, info && info.lines);
  if (!p) return fail("the box's title is not T3's remove-project wording");
  const db = { all: t3db.all, get: t3db.get };
  try {
    const env = t3db.localEnv();
    if (!env) return fail("this machine's T3 id could not be read");
    const members = Array.isArray(info.members) && info.members.length ? info.members : null;
    if (!members) return fail("the settings page's project could not be read");
    if (members.some((m) => !m || m.env !== env)) return fail("a project in the box is not on this machine's T3");
    const live = db.all("select project_id, title, workspace_root, archived_at from projection_projects where deleted_at is null");
    let ids;
    if (p.path !== null) {
      if (p.groupCount !== null) return fail("the box names both a folder and a group");
      const named = live.filter((r) => r.title === p.label && r.workspace_root === p.path), open = named.filter((r) => r.archived_at == null);
      const rows = open.length ? open : named;
      if (rows.length !== 1) return fail(`${rows.length} live projects have that name and folder`);
      if (!members.some((m) => m.id === rows[0].project_id)) return fail("the settings page shows another project than the box");
      ids = [rows[0].project_id];
    } else if (p.groupCount !== null) {
      if (String(info.display) !== p.label) return fail("the settings page shows another project than the box");
      ids = Array.from(new Set(members.map((m) => m.id)));
      if (ids.length !== p.groupCount || members.length !== p.groupCount) return fail("the page's entries do not match the box's number");
      const liveIds = new Set(live.map((r) => r.project_id));
      if (ids.some((id) => !liveIds.has(id))) return fail("a grouped entry is not a live project in T3's database");
    } else return fail("the box names no folder and no group");
    const q = ids.map(() => "?").join(",");
    const c = db.get(`select count(*) as total, coalesce(sum(archived_at is null), 0) as active, coalesce(sum(archived_at is not null), 0) as archived,
        coalesce(sum(archived_at is null and json_extract(payload_json, '$.lineage.relationshipToParent') = 'subagent'), 0) as helpers
      from orchestration_v2_projection_threads where project_id in (${q}) and deleted_at is null`, ...ids);
    const recent = db.all(`select t.title as title,
        json_extract(t.payload_json, '$.pinnedAt') is not null as pinned,
        coalesce(json_extract(t.payload_json, '$.lineage.relationshipToParent') = 'subagent', 0) as helper,
        coalesce((select max(m.created_at) from orchestration_v2_projection_messages m where m.thread_id = t.thread_id), t.updated_at) as last_at
      from orchestration_v2_projection_threads t
      where t.project_id in (${q}) and t.deleted_at is null and t.archived_at is null
      order by helper, last_at desc limit 5`, ...ids);
    const num = (v) => Number(v) || 0;
    return {
      ok: true, label: p.label, projects: ids.length, t3Count: p.t3Count,
      total: num(c.total), active: num(c.active), archived: num(c.archived), helpers: num(c.helpers),
      recent: recent.map((r) => ({ title: String(r.title || "").slice(0, 120), pinned: !!num(r.pinned), helper: !!num(r.helper) })),
    };
  } catch (e) {
    return fail(`T3's database could not be read: ${e && e.message || e}`);
  }
}
exports.countChats = countChats;
const countNote = (r) => r.ok
  ? `${r.total} chats, ${r.active} unarchived, ${r.archived} archived, ${r.helpers} unarchived helpers${r.t3Count != null ? `; T3's title says ${r.t3Count}` : ""}`
  : `could not count chats: ${r.why}`;

exports.onMessage = (from, msg) => {
  if (!msg) return;
  if (msg.t === "rmg-log") { log(String(msg.m).slice(0, 400)); return; }
  if (msg.t !== "rmg-count" || !Number.isInteger(msg.id)) return;
  const st = ctx && ctx.state;
  const wc = from === "main" ? (st && st.win && !st.win.isDestroyed() ? st.win.webContents : null) : (from && from.view ? from.view.webContents : null);
  const str = (v) => String(v == null ? "" : v);
  const members = Array.isArray(msg.members) ? msg.members.slice(0, 50).map((m) => ({ id: str(m && m.id), env: str(m && m.env), title: str(m && m.title), root: str(m && m.root) })) : null;
  const r = countChats({ title: str(msg.title), lines: Array.isArray(msg.lines) ? msg.lines.slice(0, 40).map(str) : [], members, display: msg.display == null ? null : str(msg.display) });
  log(`remove box ${JSON.stringify(str(msg.title).slice(0, 100))}: ${countNote(r)}`);
  if (alive(wc)) wc.executeJavaScript(`window.__t3split && window.__t3split.rmCountShow && window.__t3split.rmCountShow(${msg.id}, ${JSON.stringify(r)})`).catch(() => {});
};
exports.start = (c) => { ctx = c; };
exports.stop = () => { ctx = null; };
