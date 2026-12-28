import { executionTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * execution built-in tools — the `execution` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc, sql, type SQL } from 'drizzle-orm';
import { clampLimit } from '../listProjection';
import {
  executions,
  usageSnapshots,
  toolAuditEvents,
  executionMessages,
  agentHosts,
  agentHostProjects,
  errorGroups,
} from '../../../infrastructure/database/schema';
import { runTelemetryDatabase } from '../../shared/runTelemetryDatabase';
import { listAgentHostUsageSnapshots } from '../../agentHost/agentHostUsage';
import { readCloudRunUsage } from '../../runtime/cloudRunUsage';
import { N, num, obj, S, str, type Json } from '../builtinToolSchema';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { argPatch, patchNum, PATCH_BOOL, patchStr, queryPath } from '../builtinToolPatch';
import { segmentTool, routeReplayTool } from './toolFactories';
import { MERGE_GRANT_NOT_HERE } from './shared';

export const EXECUTION_TOOLS: BuiltinTool[] = [
  // ---- Executions (agent-runtime runs) — READS only. The `executions` table is tenant- AND
  //       segment-scoped. submit/cancel/post_message are SKIPPED (side-effects: they dispatch /
  //       steer live runs, not table ops). `trace` is computed by reading the same tenant+segment
  //       -scoped telemetry tables the /executions/:id/trace route reads (usage_snapshots +
  //       tool_audit_events + execution_messages — execution_messages is tenant-scoped, NO
  //       segment_id). `task_file_changes` reads the raw-SQL task_file_changes table (no drizzle
  //       model), tenant-scoped by task_id + tenant_id. ----
  segmentTool({ ...definitions['executions.list_recent'], run: async (ctx, a, seg) => { return ctx.db.select().from(executions).where(and(eq(executions.tenantId, ctx.tenantId), eq(executions.segmentId, seg))).orderBy(desc(executions.createdAt)).limit(clampLimit(a.limit)); } }),
  segmentTool({ ...definitions['executions.list_active'], run: async (ctx, _a, seg) => { return ctx.db.select().from(executions).where(and(eq(executions.tenantId, ctx.tenantId), eq(executions.segmentId, seg), sql`${executions.status} IN ('pending','running')`)).orderBy(desc(executions.createdAt)).limit(200); } }),
  segmentTool({ ...definitions['executions.get'], run: async (ctx, a, seg) => { return (await ctx.db.select().from(executions).where(and(eq(executions.id, idArg(a.id, 'id')), eq(executions.tenantId, ctx.tenantId), eq(executions.segmentId, seg))).limit(1))[0] ?? null; } }),
  segmentTool({ ...definitions['executions.list_for_task'], run: async (ctx, a, seg) => { return ctx.db.select().from(executions).where(and(eq(executions.taskId, idArg(a.taskId, 'taskId')), eq(executions.tenantId, ctx.tenantId), eq(executions.segmentId, seg))).orderBy(desc(executions.createdAt)).limit(200); } }),
  segmentTool({
    ...definitions['executions.trace'],
    run: async (ctx, a, seg) => {
      const id = idArg(a.id, 'id');
      const [execution] = await ctx.db.select().from(executions).where(and(eq(executions.id, id), eq(executions.tenantId, ctx.tenantId), eq(executions.segmentId, seg))).limit(1);
      if (!execution) return null;
      // Cloud runs are keyed by execution_id; host runs by (agent_host_id, session_key).
      // The run-telemetry tables are tenant-level (like the usage ledger) and live on
      // their own database: the SEGMENT boundary is the execution read above, which is
      // segment-checked on core, and every telemetry filter is keyed by that run.
      const isCloudRun = execution.agentHostId == null || !execution.sessionId;
      const hostUsageFilter = and(eq(usageSnapshots.tenantId, ctx.tenantId), eq(usageSnapshots.agentHostId, execution.agentHostId!), eq(usageSnapshots.sessionKey, execution.sessionId!));
      const tenantIdToolFilter = isCloudRun
        ? and(eq(toolAuditEvents.tenantId, ctx.tenantId), eq(toolAuditEvents.executionId, id))
        : and(eq(toolAuditEvents.tenantId, ctx.tenantId), eq(toolAuditEvents.agentHostId, execution.agentHostId!), eq(toolAuditEvents.sessionKey, execution.sessionId!));
      const telemetryDb = runTelemetryDatabase(ctx.db);
      // A cloud run's per-turn usage is its billing-ledger rows (no second written copy).
      const usage = isCloudRun ? await readCloudRunUsage(ctx.db, ctx.tenantId, id) : await telemetryDb.select().from(usageSnapshots).where(hostUsageFilter).orderBy(desc(usageSnapshots.ts)).limit(500);
      const toolEvents = await telemetryDb.select().from(toolAuditEvents).where(tenantIdToolFilter).orderBy(desc(toolAuditEvents.ts)).limit(500);
      const messages = await ctx.db.select().from(executionMessages).where(and(eq(executionMessages.executionId, id), eq(executionMessages.tenantId, ctx.tenantId))).orderBy(executionMessages.createdAt).limit(500);
      return { execution, trace: { source: isCloudRun ? 'cloud-telemetry' : 'runtime-fallback', usageSnapshots: usage, toolEvents, messages } };
    },
  }),
  { ...definitions['executions.task_file_changes'], run: async (ctx, a) => (await ctx.db.execute(sql`SELECT path, change, agent, execution_id AS "executionId", created_at AS "createdAt" FROM task_file_changes WHERE task_id = ${idArg(a.taskId, 'taskId')} AND tenant_id = ${ctx.tenantId} ORDER BY created_at DESC LIMIT 500`)).rows },
  // ---- Executions (writes) — dispatch/steer live runs via route replay (reuses the
  //       runtime route's gating + dispatch logic; not a simple table op). ----
  routeReplayTool({ ...definitions['executions.submit'], description: `Submit a task for agent execution (dispatches to an agent host or the cloud). ${MERGE_GRANT_NOT_HERE}`, parameters: obj({ taskId: N, agentHostId: N, sessionId: S, payload: S }, ['taskId']), method: 'POST', path: '/api/runtime/executions', body: (a) => ({ taskId: idArg(a.taskId, 'taskId'), ...(a.agentHostId != null ? { agentHostId: idArg(a.agentHostId, 'agentHostId') } : {}), ...(a.sessionId != null ? { sessionId: str(a.sessionId) } : {}), ...(a.payload != null ? { payload: str(a.payload) } : {}) }) }),
  routeReplayTool({ ...definitions['executions.cancel'], method: 'POST', path: (a) => `/api/runtime/executions/${idArg(a.id, 'id')}/cancel` }),
  routeReplayTool({ ...definitions['executions.post_message'], method: 'POST', path: (a) => `/api/runtime/executions/${idArg(a.id, 'id')}/messages`, body: (a) => ({ text: str(a.text) }) }),

  // ---- Quality / error observability (read): production errors the Quality pillar
  //       fingerprint-groups, so the Brain (web AND editor) can see what is breaking
  //       and fix it — the "error → fix" loop, callable from either surface. ----
  { ...definitions['quality.list_error_groups'], run: (ctx, a) => {
    const conds: SQL[] = [eq(errorGroups.tenantId, ctx.tenantId)];
    if (a.projectId != null) conds.push(eq(errorGroups.projectId, idArg(a.projectId, 'projectId')));
    if (a.status != null) conds.push(eq(errorGroups.status, str(a.status)));
    if (a.level != null) conds.push(eq(errorGroups.level, str(a.level)));
    return ctx.db.select().from(errorGroups).where(and(...conds)).orderBy(desc(errorGroups.lastSeen)).limit(a.limit != null ? Math.min(num(a.limit), 100) : 50);
  } },
  { ...definitions['quality.get_error_group'], run: async (ctx, a) => (await ctx.db.select().from(errorGroups).where(and(eq(errorGroups.id, str(a.id)), eq(errorGroups.tenantId, ctx.tenantId))).limit(1))[0] ?? null },

  // ---- Integrations (read): integrations.list already exists above (line ~1088, secret-safe,
  //       tenant-scoped) — not re-added here to keep advertised names unique. ----

  // ---- Agent hosts (self-hosted runners) — agent_hosts is tenant- AND segment-scoped. register /
  //       deregister SKIPPED (mint/revoke API keys). ----
  segmentTool({ ...definitions['agent_hosts.list'], run: async (ctx, _a, seg) => { return ctx.db.select().from(agentHosts).where(and(eq(agentHosts.tenantId, ctx.tenantId), eq(agentHosts.segmentId, seg))).orderBy(desc(agentHosts.createdAt)).limit(200); } }),
  // agent_host_projects is tenant- AND segment-scoped (composite PK tenantId+agentHostId+projectId).
  segmentTool({ ...definitions['agent_host_projects.list'], run: async (ctx, a, seg) => { return ctx.db.select().from(agentHostProjects).where(and(eq(agentHostProjects.tenantId, ctx.tenantId), eq(agentHostProjects.segmentId, seg), eq(agentHostProjects.agentHostId, idArg(a.agentHostId, 'agentHostId')))).limit(200); } }),
  // usage_snapshots is tenant-level run telemetry on its own database; the segment boundary
  // is the host, which is checked against the caller's segment on core first.
  segmentTool({ ...definitions['usage_snapshots.list'], run: async (ctx, a, seg) => { const hostId = idArg(a.agentHostId, 'agentHostId'); const [host] = await ctx.db.select({ id: agentHosts.id }).from(agentHosts).where(and(eq(agentHosts.id, hostId), eq(agentHosts.tenantId, ctx.tenantId), eq(agentHosts.segmentId, seg))).limit(1); if (!host) return []; return listAgentHostUsageSnapshots(ctx.db, ctx.tenantId, hostId, clampLimit(a.limit)); } }),

  // =====================================================================
  // Web-Brain parity tail — every remaining web platformActions capability,
  // ported by REPLAYING its real /api route (reuses the route's logic + role
  // gates). Tool names are the web cap's exact `domain.method` so the web
  // Brain's catalog-exclude matches and the capability lives in ONE place.
  // The only web caps intentionally left web-only are the client-local
  // navigation actions (navigate_to / open_project).
  // =====================================================================

  // ---- Agent hosts (register / deregister / tool audit) ----
  routeReplayTool({ ...definitions['agent_hosts.register'], method: 'POST', path: '/api/agent-hosts', body: (a) => ({ name: str(a.name).trim() }) }),
  routeReplayTool({ ...definitions['agent_hosts.deregister'], method: 'DELETE', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}` }),
  routeReplayTool({ ...definitions['agent_hosts.tool_audit'], method: 'GET', path: (a) => queryPath(`/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/tool-audit`, a, { runId: patchStr, limit: patchNum }) }),

  // ---- Agent host config (runtime config JSON) ----
  routeReplayTool({ ...definitions['agent_host_config.get'], method: 'GET', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/config` }),
  routeReplayTool({ ...definitions['agent_host_config.update'], method: 'PUT', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/config`, body: (a) => ({ config: (a.config ?? {}) as Json }) }),

  // ---- Agent host ↔ project associations ----
  routeReplayTool({ ...definitions['agent_host_projects.assign'], method: 'PUT', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/projects/${idArg(a.projectId, 'projectId')}`, body: (a) => ({ role: a.role != null ? str(a.role) : undefined }) }),
  routeReplayTool({ ...definitions['agent_host_projects.unassign'], method: 'DELETE', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/projects/${idArg(a.projectId, 'projectId')}` }),

  // ---- Agent host skills ----
  // The canonical kebab `/api/skill-assignments/agent-hosts/:id` routes. (These replaced
  // `?agentHostId=`, `/agentHost/:id` and `/:assignmentId`, which the API never served.)
  routeReplayTool({ ...definitions['agent_host_skills.list'], method: 'GET', path: (a) => `/api/skill-assignments/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}` }),
  routeReplayTool({ ...definitions['agent_host_skills.assign'], method: 'POST', path: (a) => `/api/skill-assignments/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}`, body: (a) => ({ skillSlug: str(a.skillSlug) }) }),
  routeReplayTool({ ...definitions['agent_host_skills.revoke'], method: 'DELETE', path: (a) => `/api/skill-assignments/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/${encodeURIComponent(str(a.skillSlug))}` }),

  // ---- Agent host channels (multi-channel messaging) ----
  routeReplayTool({ ...definitions['channels.list'], method: 'GET', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/channels` }),
  routeReplayTool({ ...definitions['channels.create'], method: 'POST', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/channels`, body: (a) => ({ platform: str(a.platform), name: str(a.name), config: a.config != null ? str(a.config) : undefined, ...(typeof a.enabled === 'boolean' ? { enabled: a.enabled } : {}) }) }),
  routeReplayTool({ ...definitions['channels.update'], method: 'PATCH', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/channels/${encodeURIComponent(str(a.channelId))}`, body: (a) => argPatch(a, { name: patchStr, config: patchStr, enabled: PATCH_BOOL }) }),
  routeReplayTool({ ...definitions['channels.delete'], method: 'DELETE', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/channels/${encodeURIComponent(str(a.channelId))}` }),

  // ---- Agent host workspace (synced directories + files) ----
  routeReplayTool({ ...definitions['workspace.list_directories'], method: 'GET', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/directories` }),
  routeReplayTool({ ...definitions['workspace.list_files'], method: 'GET', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/directories/${idArg(a.directoryId, 'directoryId')}/files` }),
  routeReplayTool({ ...definitions['workspace.trigger_sync'], method: 'POST', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/directories/${idArg(a.directoryId, 'directoryId')}/sync` }),

  // ---- Dispatch (send a command payload to an agent host via the relay) ----
  routeReplayTool({ ...definitions['dispatch.send'], method: 'POST', path: (a) => `/api/agent-hosts/${idArg(a.agentHostId, 'agentHostId')}/dispatch`, body: (a) => (a.payload ?? {}) as Json }),

  // ---- Autonomous boards (live dispatch status) ----
  routeReplayTool({ ...definitions['boards.dispatches'], method: 'GET', path: (a) => `/api/boards/${encodeURIComponent(str(a.boardId))}/dispatches` }),

  // ---- Marketplace: hire a published agent (purchase flow) ----
  routeReplayTool({ ...definitions['agents_published.hire'], method: 'POST', path: (a) => `/api/workforce/agents/${encodeURIComponent(str(a.agentId))}/hire`, body: () => ({}) }),

  // ---- Marketplace artifact stats (likes/installs) ----
  { ...definitions['marketplace_stats.get_stats'], run: (ctx, a) => { const slugs = Array.isArray(a.slugs) ? a.slugs.map(str) : []; const q = new URLSearchParams({ type: str(a.type), slugs: slugs.join(',') }); return replayRoute(ctx, 'GET', `/api/marketplace-stats/stats?${q.toString()}`); } },
  routeReplayTool({ ...definitions['marketplace_stats.toggle_like'], method: 'POST', path: '/api/marketplace-stats/like', body: (a) => ({ artifactType: str(a.type), artifactSlug: str(a.artifactSlug) }) }),
];
