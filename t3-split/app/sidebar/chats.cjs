"use strict";
const path = require("path"), os = require("os");
const t3db = require("../../t3db.cjs");
const db = { prepare: (sql) => t3db.stmt(sql) };
function readForks() {
  const rows = db.prepare(`select c.thread_id as id, p.thread_id as parent
    from orchestration_v2_projection_threads c
    join orchestration_v2_projection_threads p
      on p.thread_id = coalesce(json_extract(c.payload_json, '$.forkedFrom.threadId'), json_extract(c.payload_json, '$.lineage.parentThreadId'))
      and p.deleted_at is null and p.archived_at is null
    where c.deleted_at is null and c.archived_at is null and json_extract(c.payload_json, '$.lineage.relationshipToParent') = 'fork'
      and p.thread_id <> c.thread_id
    order by c.thread_id`).all();
  const forks = {};
  for (const r of rows) forks[r.id] = r.parent;
  return forks;
}
function archiveSnapshot(request) {
  if (!t3db.localEnv()) return null;
  if (request.check) {
    const {env,id} = request.check;
    if (env !== t3db.localEnv() || typeof id !== "string" || !id) return null;
    if (request.check.settled) {
      const r = db.prepare(`with family(id) as (
          select ?1 union select c.thread_id from orchestration_v2_projection_threads c
          where json_extract(c.payload_json,'$.lineage.parentThreadId')=?1 and json_extract(c.payload_json,'$.lineage.sideChat')=1
            and c.deleted_at is null and c.archived_at is null)
        select t.title, coalesce(json_extract(t.payload_json,'$.settledAt'),t.updated_at,t.created_at) stamp
        from orchestration_v2_projection_threads t join projection_projects p on p.project_id=t.project_id
        where t.thread_id=?1 and t.project_id=?2 and t.deleted_at is null and t.archived_at is null
          and p.deleted_at is null and p.archived_at is null
          and json_extract(t.payload_json,'$.settledOverride')='settled'
          and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'
          and not ${t3db.sql.unfinished("select id from family")}`).get(id,request.check.projectId);
      return r ? {env,id,title:r.title,stamp:r.stamp} : null;
    }
    if (request.check.state) {
      const r = db.prepare(`select t.title, t.project_id projectId, t.archived_at archivedAt,
          json_extract(t.payload_json,'$.settledOverride') settledOverride,
          json_extract(t.payload_json,'$.snoozedUntil') snoozedUntil, json_extract(t.payload_json,'$.group') grp
        from orchestration_v2_projection_threads t join projection_projects p on p.project_id=t.project_id
        where t.thread_id=? and t.project_id=? and t.deleted_at is null and p.deleted_at is null and p.archived_at is null
          and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'`).get(id,request.check.projectId);
      return r ? {env,id,...r} : null;
    }
    const r = db.prepare(`select t.archived_at stamp,t.project_id projectId
      from orchestration_v2_projection_threads t left join projection_projects p on p.project_id=t.project_id
      where t.thread_id=? and t.deleted_at is null and p.deleted_at is null
        and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'`).get(id);
    if (!r || r.projectId !== request.check.projectId) return null;
    return {env,id,stamp:r.stamp};
  }
  const rows = db.prepare(`select t.thread_id id, t.title, t.archived_at stamp,
      p.title project, t.project_id projectId
    from orchestration_v2_projection_threads t
    left join projection_projects p on p.project_id = t.project_id
    where t.archived_at is not null and t.deleted_at is null and p.deleted_at is null
      and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'
    order by t.archived_at desc, t.thread_id desc`).all();
  return { env: t3db.localEnv(),rows};
}
function readProjectHistory() {
  if (!t3db.localEnv()) return null;
  const rows = db.prepare(`select t.project_id project, t.thread_id id, t.title,
      'Settled' section,
      coalesce(json_extract(t.payload_json,'$.settledAt'), t.updated_at, t.created_at) stamp,
      json_extract(t.payload_json,'$.snoozedUntil') snoozedUntil, json_extract(t.payload_json,'$.group') grp
    from orchestration_v2_projection_threads t
    join projection_projects p on p.project_id=t.project_id
    where p.deleted_at is null and p.archived_at is null and t.deleted_at is null
      and t.thread_id not in (
        select m.thread_id from scheduled_tasks s join orchestration_v2_projection_messages m
          on m.message_id >= 'scheduled-task-message:' || s.task_id || ':'
         and m.message_id < 'scheduled-task-message:' || s.task_id || ';'
        where m.thread_id is not null
      )
      and t.archived_at is null and json_extract(t.payload_json,'$.settledOverride')='settled'
      and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'
    order by stamp desc, t.thread_id`).all();
  return { env: t3db.localEnv(), rows};
}
function readWorkers() {
  if (!t3db.localEnv()) return [];
  const rows = db.prepare(`with candidates(id) as (
      select thread_id from orchestration_v2_projection_runs
        where status in ${t3db.sql.OPEN}
      union select child_thread_id from orchestration_v2_projection_subagents
        where status in ${t3db.sql.OPEN}
      union select thread_id from orchestration_v2_projection_runtime_requests where status='pending'
    )
    select c.thread_id id, c.title, p.thread_id parent,
      json_extract(c.payload_json,'$.lineage.relationshipToParent') kind,
      json_extract(c.payload_json,'$.creationSource') source,
      r.status runStatus, s.status agentStatus, s.origin, s.thread_id owner, branch.child_thread_id nestedUnder,
      exists (select 1 from orchestration_v2_projection_runtime_requests req
              where req.thread_id=c.thread_id and req.status='pending') pending
    from candidates a
    join orchestration_v2_projection_threads c on c.thread_id=a.id
    join orchestration_v2_projection_threads p on p.thread_id=case
      when json_extract(c.payload_json,'$.lineage.relationshipToParent')='fork'
      then coalesce(json_extract(c.payload_json,'$.forkedFrom.threadId'),json_extract(c.payload_json,'$.lineage.parentThreadId'))
      else json_extract(c.payload_json,'$.lineage.parentThreadId') end
    left join orchestration_v2_projection_runs r on r.run_id=(
      select latest.run_id from orchestration_v2_projection_runs latest
      where latest.thread_id=c.thread_id and latest.status not in ('queued', 'rolled_back') order by latest.ordinal desc limit 1)
    left join orchestration_v2_projection_subagents s on s.subagent_id=(
      select recent.subagent_id from orchestration_v2_projection_subagents recent
      where recent.child_thread_id=c.thread_id order by recent.started_at desc, recent.subagent_id desc limit 1)
    left join orchestration_v2_projection_subagents branch on branch.subagent_id=s.parent_node_id
      and branch.thread_id=s.thread_id and branch.run_id=s.run_id and branch.origin='provider_native'
    where c.thread_id<>p.thread_id and c.deleted_at is null and c.archived_at is null
      and p.deleted_at is null and p.archived_at is null
      and json_extract(c.payload_json,'$.lineage.relationshipToParent') in ('fork','subagent')
    order by coalesce(s.started_at,''), c.thread_id`).all();
  const active = new Set(["preparing","starting","running","waiting","pending"]);
  const result = [];
  for (const row of rows) {
    const { id, title, parent, kind, source, origin, owner, pending } = row;
    const native = source === "provider" && origin === "provider_native";
    if (kind === "subagent" && (owner !== parent || !(native || (source === "mcp" && origin === "app_owned")))) continue;
    if (kind === "fork" && origin) continue;
    const status = native ? row.agentStatus : row.runStatus || row.agentStatus;
    if (!active.has(status) && !pending) continue;
    result.push({ id, title, parent, kind, status, pending, readOnly: native, env: t3db.localEnv(),
      nestedUnder: native ? row.nestedUnder : null });
  }
  const nativeIds = new Set(result.filter(r => r.readOnly).map(r => r.id));
  for (const r of result) if (nativeIds.has(r.nestedUnder) && r.id !== r.nestedUnder) r.parent = r.nestedUnder;
  if (!result.length) return [];
  const findAncestor = db.prepare(`select c.thread_id id, case when json_extract(c.payload_json,'$.settledOverride')='settled' then null else c.title end title,
      p.thread_id parent,
      json_extract(c.payload_json,'$.creationSource')='provider' readOnly
      from orchestration_v2_projection_threads c
      join orchestration_v2_projection_threads p on p.thread_id=json_extract(c.payload_json,'$.lineage.parentThreadId')
      join orchestration_v2_projection_subagents s on s.subagent_id=(
        select prev.subagent_id from orchestration_v2_projection_subagents prev where prev.child_thread_id=c.thread_id
        order by prev.started_at desc, prev.subagent_id desc limit 1)
      where s.thread_id=p.thread_id and (
        (s.origin='app_owned' and json_extract(c.payload_json,'$.creationSource')='mcp') or
        (s.origin='provider_native' and json_extract(c.payload_json,'$.creationSource')='provider'))
        and c.thread_id=? and json_extract(c.payload_json,'$.lineage.relationshipToParent')='subagent'
        and p.deleted_at is null and p.archived_at is null and c.deleted_at is null and c.archived_at is null`);
  const seen = new Set(result.map(r => r.id));
  for (let i = 0; i < result.length; i++) {
    const id = result[i].parent;
    if (seen.has(id)) continue;
    seen.add(id);
    const ancestor = findAncestor.get(id);
    if (ancestor) result.push({ ...ancestor, env: t3db.localEnv(), contextOnly: true, kind: "subagent" });
  }
  const ancestors = new Map(result.filter(r => r.contextOnly).map(r => [r.id, r]));
  return result.filter(r => !r.contextOnly).map(r => {
    const path = new Set();
    while (ancestors.has(r.parent) && !path.has(r.parent)) {
      path.add(r.parent);
      const link = ancestors.get(r.parent);
      if (!r.via) r.via = link.title;
      r.parent = link.parent;
    }
    return r;
  });
}
const OPEN_RUN = /^(queued|pending|preparing|starting|running|waiting)$/;
function readQueue() {
  if (!t3db.localEnv()) return null;
  const rows = db.prepare(`select t.thread_id id, t.title, t.project_id projectId, t.created_at made,
      json_extract(t.payload_json,'$.lastVisitedAt') visited,
      json_extract(t.payload_json,'$.snoozedUntil') snooze,
      json_extract(t.payload_json,'$.snoozedAt') snoozedAt,
      case when json_extract(t.payload_json,'$.settledOverride')='active' then json_extract(t.payload_json,'$.unsettledAt') end reopened,
      json_extract(t.payload_json,'$.pendingSubagentRequest') is not null helperAsks,
      r.status, r.completed_at completed, r.requested_at started,
      request.kind requested, request.created_at asked,
      (select p.workspace_root from projection_projects p where p.project_id=t.project_id) root,
      case when r.status = 'completed' then exists (
        select 1 from orchestration_v2_projection_messages answer
        where answer.run_id = r.run_id and answer.thread_id=t.thread_id
          and answer.role = 'assistant' and answer.streaming=0
      ) end answered
    from orchestration_v2_projection_threads t
    left join orchestration_v2_projection_runs r on r.run_id = (
      select latest.run_id from orchestration_v2_projection_runs latest
      where latest.thread_id=t.thread_id and latest.status <> 'rolled_back' order by latest.ordinal desc limit 1
    )
    left join orchestration_v2_projection_runtime_requests request on request.runtime_request_id = (
      select pending.runtime_request_id from orchestration_v2_projection_runtime_requests pending
      where pending.thread_id=t.thread_id and pending.status='pending'
      order by pending.created_at, pending.runtime_request_id limit 1
    )
    where t.deleted_at is null and t.archived_at is null
      and coalesce(json_extract(t.payload_json,'$.settledOverride'),'') <> 'settled'
      and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'
    order by t.thread_id`).all();
  const scratchRoot = path.join(os.homedir(), ".t3", "scratch"), at = (v) => Date.parse(v || "") || 0;
  return rows.map(({ root, reopened, ...row }) => ({ ...row, env: t3db.localEnv(), scratch: !!root && path.relative(scratchRoot, root) === "",
    open: OPEN_RUN.test(row.status) || !!row.requested || !!row.helperAsks || at(reopened) > Math.max(at(row.completed), at(row.started)) }));
}
function readHome() {
  const rows = db.prepare(`select t.thread_id as id, t.title, t.created_at as made, json_extract(t.payload_json, '$.group.name') as g,
      json_extract(t.payload_json, '$.group') as gj, json_extract(t.payload_json, '$.projectId') as pid,
      json_extract(t.payload_json, '$.settledOverride') as so, json_extract(t.payload_json, '$.snoozedUntil') as su,
      coalesce(json_extract(t.payload_json, '$.forkedFrom.threadId'), json_extract(t.payload_json, '$.lineage.parentThreadId')) as parent,
      (select max(coalesce(r.completed_at, r.requested_at)) from orchestration_v2_projection_runs r where r.thread_id = t.thread_id) as last_at
    from orchestration_v2_projection_threads t
    where t.deleted_at is null and t.archived_at is null and json_extract(t.payload_json, '$.group.name') is not null
      and coalesce(json_extract(t.payload_json, '$.lineage.relationshipToParent'), '') <> 'subagent'`).all();
  const busy = new Set(db.prepare("select distinct thread_id as id from orchestration_v2_projection_runs where status in " + t3db.sql.BUSY).all().map((r) => r.id));
  const scratchRoot = path.join(os.homedir(), ".t3", "scratch");
  const projs = new Map(db.prepare("select project_id as id, title, workspace_root from projection_projects where deleted_at is null and archived_at is null").all()
    .map(p => [p.id, { id: p.id, title: p.title || "", scratch: !!p.workspace_root && path.relative(scratchRoot, p.workspace_root) === "" }]));
  const out = [];
  for (const r of rows) {
    if (!t3db.isSection(r.g)) continue;
    const at = r.last_at || null;
    let gobj = null; try { const o = JSON.parse(r.gj); if (o && typeof o.id === "string" && typeof o.name === "string") gobj = o; } catch {}
    out.push({ id: r.id, title: r.title || "", group: r.g.trim(), parent: r.parent || null, busy: busy.has(r.id), at: at || r.made || null,
      route: t3db.localEnv() ? `#/${t3db.localEnv()}/${encodeURIComponent(r.id)}` : null,
      env: t3db.localEnv() || null, gobj, proj: projs.get(r.pid) || null,
      settled: r.so === "settled", snoozedUntil: typeof r.su === "string" ? r.su : null });
  }
  out.sort((a, b) => a.group.localeCompare(b.group) || a.title.replace(/^\W+/, "").localeCompare(b.title.replace(/^\W+/, "")));
  return out;
}
function readRuns() {
  const ids = require("../../scheduled.cjs").read().flatMap(task => task.family.map(row => row.threadId));
  return [...new Set(ids)].sort();
}
module.exports = { readForks, archiveSnapshot, readProjectHistory, readWorkers, readQueue, readHome, readRuns };
