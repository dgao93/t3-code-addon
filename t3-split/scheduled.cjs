
"use strict";

const t3db = require("./t3db.cjs");

const open = () => ({ prepare: (sql) => t3db.stmt(sql) });

const { BUSY, needs } = require("./app/rules.cjs");
function recordKind(row) {
  if (!row) return null;
  if (row.approval) return "approval";
  if (row.input) return "input";
  if (row.request != null) return "request";
  if (row.run === "failed") return "failed";
  return BUSY.includes(row.run) ? "working" : null;
}
function familyRows(task, latest) {
  const prefix = `scheduled-task-message:${task.task_id}:`;
  return t3db.stmt(`with recursive members(id) as (
    select thread_id from orchestration_v2_projection_messages where message_id >= ? and message_id < ?
    union select ? union select ?
    union select c.thread_id from orchestration_v2_projection_threads c join members p
      on coalesce(json_extract(c.payload_json, '$.forkedFrom.threadId'), json_extract(c.payload_json, '$.lineage.parentThreadId')) = p.id
      where c.project_id is ? and json_extract(c.payload_json, '$.lineage.relationshipToParent') = 'fork'
  ) select t.thread_id as id, t.title, t.created_at as made, json_extract(t.payload_json,'$.group.name') as g from orchestration_v2_projection_threads t join members on members.id=t.thread_id
    where t.project_id is ? and t.deleted_at is null and t.archived_at is null
      and coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'') <> 'subagent'
      and coalesce(json_extract(t.payload_json,'$.settledOverride'),'') <> 'settled'
      and coalesce(json_extract(t.payload_json,'$.snoozedUntil'),'') <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
      and json_extract(t.payload_json,'$.pinnedAt') is null
    order by t.created_at desc, t.thread_id`).all(prefix, prefix + "\uffff", latest, task.thread_id, task.project_id, task.project_id)
    .filter((row) => !t3db.isSection(row.g));
}

const readTasks = () => {
  const env = t3db.localEnv();
  const d = open();
  const tasks = d.prepare("select task_id, title, enabled, project_id, thread_id, last_run_at, last_run_status, coalesce(last_run_error like 'Missed a scheduled run%',0) missed_start from scheduled_tasks order by created_at").all();
  const history = d.prepare(`select m.thread_id, m.created_at, m.message_id, t.archived_at,
      json_extract(t.payload_json,'$.settledOverride') as settled,
      json_extract(t.payload_json,'$.snoozedUntil') as snoozed
    from orchestration_v2_projection_messages m
    join orchestration_v2_projection_threads t on t.thread_id = m.thread_id
    where m.message_id >= ? and m.message_id < ? and t.deleted_at is null
    order by m.created_at desc, m.message_id desc`);
  const bound = d.prepare(`select thread_id, created_at, archived_at, json_extract(payload_json,'$.settledOverride') as settled,
      json_extract(payload_json,'$.snoozedUntil') as snoozed from orchestration_v2_projection_threads
    where thread_id=? and project_id is ? and deleted_at is null`);
  const imported = d.prepare(`select t.thread_id, (select max(m.created_at) from orchestration_v2_projection_messages m
      where m.thread_id = t.thread_id) as last_at
    from orchestration_v2_projection_threads t
    where t.title = ? and t.project_id = ? and t.deleted_at is null and t.archived_at is null and t.thread_id like 'import:claudeAgent:%'
    order by last_at desc limit 1`);
  const chatState = d.prepare(`select exists(select 1 from orchestration_v2_projection_runtime_requests pending
        where pending.thread_id=t.thread_id and pending.status='pending' and pending.kind<>'user_input') as approval,
      exists(select 1 from orchestration_v2_projection_runtime_requests pending
        where pending.thread_id=t.thread_id and pending.status='pending' and pending.kind='user_input') as input,
      json_extract(t.payload_json, '$.pendingSubagentRequest') as request,
      (select r.status from orchestration_v2_projection_runs r where r.thread_id = t.thread_id and r.status <> 'rolled_back' order by r.ordinal desc limit 1) as run
    from orchestration_v2_projection_threads t where t.thread_id = ?`);
  const kindOf = (threadId) => threadId ? recordKind(chatState.get(threadId)) : null;
  const routeFor = id => env && id ? `#/${env}/${encodeURIComponent(id)}` : null;
  const sameTitle = new Map();
  for (const t of tasks) { const k = `${t.project_id}\u0000${t.title}`; sameTitle.set(k, (sameTitle.get(k) || 0) + 1); }
  return tasks.map((t) => {
    const prefix = `scheduled-task-message:${t.task_id}:`;
    const events = history.all(prefix, prefix + "\uffff");
    let r = events[0] || (t.thread_id ? bound.get(t.thread_id, t.project_id) : null);
    let fromApp = false;
    if (!r && t.project_id && sameTitle.get(`${t.project_id}\u0000${t.title}`) === 1) {
      const i = imported.get(t.title, t.project_id);
      if (i && i.last_at) { r = { thread_id: i.thread_id, created_at: i.last_at }; fromApp = true; }
    }
    const lastRunAt = t.last_run_at || r?.created_at || null;
    const threadId = r?.thread_id || null;
    const failed = t.last_run_status === "failed";
    const missed = failed && (!!t.missed_start || !events.length || Date.parse(lastRunAt) - Date.parse(events[0].created_at) > 60000);
    const currentKind = threadId && !r.archived_at ? kindOf(threadId) : null;
    const kind = failed && !needs(currentKind) && (missed || currentKind !== "working") ? "failed" : currentKind;
    const family = env ? familyRows(t, fromApp ? null : threadId).map(row => ({
      threadId: row.id, title: row.title, key: env + ":" + row.id, route: routeFor(row.id),
      made: row.made, kind: row.id === threadId ? currentKind : kindOf(row.id)
    })) : [];
    const members = new Map(family.map(row => [row.threadId, row]));
    const seen = new Set(r?.archived_at ? [] : [threadId]);
    const previous = events.slice(r?.archived_at ? 0 : 1).map(event => {
      const id = event.thread_id, member = members.get(id), repeated = seen.has(id);
      seen.add(id);
      const archived = !!event.archived_at;
      const shelf = archived ? "Archived" : event.settled === "settled" ? "Settled" :
        Date.parse(event.snoozed) > Date.now() ? "Snoozed" : null;
      return { eventId: event.message_id, at: event.created_at, threadId: id, shelf, repeated,
        route: archived ? null : routeFor(id), key: !repeated && member ? member.key : null,
        title: member?.title || t.title, kind: !repeated && member ? member.kind : null };
    });
    const children = family.filter(row => !seen.has(row.threadId));
    const details = [...previous, ...children].sort((a,b) => Date.parse(b.at || b.made) - Date.parse(a.at || a.made));
    return {
      id: t.task_id,
      title: t.title,
      enabled: !!t.enabled,
      putAway: !!r && (r.settled === "settled" || Date.parse(r.snoozed) > Date.now()),
      lastRunAt, threadId, kind, missed, failed, family, details, fromApp,
      runKey: members.get(threadId)?.key || null,
      route: r && !r.archived_at ? routeFor(threadId) : null,
      archived: !!r?.archived_at
    };
  });
};
let last = null;
exports.read = () => {
  const at = Date.now(), mark = `${t3db.version()}, ${t3db.localEnv()}`;
  if (!last || last.mark !== mark || at < last.at || at - last.at >= 1000) last = { mark, at, list: readTasks() };
  return last.list;
};
exports.close = () => { last = null; t3db.close(); };

exports.css = `
.t3s-sched{list-style:none;margin:8px 0 6px}
.t3s-sched .t3s-rows{display:flex;flex-direction:column;gap:1px;margin-top:1px}
.t3s-sched .t3s-sr,.t3d-card .t3s-sr{display:flex;align-items:center;gap:8px;height:36px;padding:0 10px 0 36px;border-radius:6px;cursor:pointer;user-select:none;outline:none;font:400 14px/20px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:color-mix(in oklab,var(--sidebar-foreground) 75%,transparent)}
.t3s-sched .t3s-task,.t3d-card .t3s-task{position:relative}
.t3s-sr .t3s-open,.t3s-sr .t3s-disc,.t3s-inactive{appearance:none;display:flex;align-items:center;gap:8px;background:none;color:inherit;border:0;padding:0;font:inherit;text-align:left;cursor:pointer;border-radius:5px}
.t3s-sr .t3s-open{flex:1;min-width:0;height:100%}
.t3s-sr .t3s-disc{flex:none;width:26px;height:26px;margin-right:-7px;justify-content:center;color:var(--sidebar-muted-foreground)}
.t3s-open .t3s-sm,.t3s-open .t3s-sk{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3s-sched .t3s-sr .t3s-open :is(.t3s-sm,.t3s-sk),.t3d-card .t3s-sr .t3s-open :is(.t3s-sm,.t3s-sk){flex:0 1 auto;min-width:0}
.t3s-sr .t3s-disc:hover,.t3s-inactive:hover{background:var(--sidebar-row-hover);color:var(--sidebar-foreground)}
.t3s-sr button:focus-visible,.t3s-inactive:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3s-rows .t3s-inactive{height:32px;padding:0 10px 0 36px;margin-top:3px;gap:8px;font-size:13px;color:var(--sidebar-muted-foreground)}
.t3s-inactive span{margin-left:auto;white-space:nowrap;font-size:12px;font-variant-numeric:tabular-nums}
.t3s-sched .t3s-sr.t3s-archived{cursor:default;color:var(--sidebar-muted-foreground)}
.t3s-sched .t3s-member,.t3d-card .t3s-member{position:relative;padding-left:56px;--t3f-ex:40px;--t3f-c:color-mix(in srgb,var(--sidebar-foreground,currentColor) 30%,var(--sidebar,var(--background)))}
.t3s-sched .t3s-sr.t3s-archive-toggle,.t3d-card .t3s-sr.t3s-archive-toggle{appearance:none;background:none;border:0;text-align:left;color:var(--sidebar-muted-foreground);font-size:13px;gap:8px}
.t3s-sched .t3s-archive-toggle:is(:hover,:focus-visible){background:var(--sidebar-row-hover);color:var(--sidebar-foreground)}
.t3s-sched .t3s-archived,.t3d-card .t3s-archived{margin-left:20px}
.t3s-sched .t3s-archived:hover{background:transparent;color:var(--sidebar-muted-foreground)}
.t3s-member:not(.t3s-archive-toggle):has(+ .t3s-member){--t3f-bg:linear-gradient(var(--t3f-c),var(--t3f-c));--t3f-bp:var(--t3f-ex) 0}
.t3s-sched .t3s-sr:hover,.t3s-sched .t3s-sr:focus-visible{background:var(--sidebar-row-hover);color:var(--sidebar-foreground)}
.t3s-sched .t3s-sr.on{background:var(--sidebar-row-active);color:var(--sidebar-foreground);font-weight:500}
.t3d-card .t3s-sr.on{color:var(--sidebar-foreground)}
.t3s-sched .t3s-sr .t3s-st,.t3d-card .t3s-sr .t3s-st{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3s-sched .t3s-sr .t3s-sm,.t3d-card .t3s-sr .t3s-sm{flex:none;font-size:12px;line-height:16px;color:var(--sidebar-muted-foreground)}
.t3s-sched .t3s-sr.off .t3s-st,.t3d-card .t3s-sr.off .t3s-st{opacity:.6}
.t3s-sched .t3s-sk,.t3d-card .t3s-sk{flex:none;font-size:12px;line-height:16px;font-weight:500}
`;

exports.mount = require("./app/pagebundle.cjs").part("scheduled");
