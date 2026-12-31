import { platformTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * platform built-in tools — the `platform` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq } from 'drizzle-orm';
import { DEP_TYPES } from '../../task/taskDependencies';
import { ideAgents, projectRoleAssignments } from '../../../infrastructure/database/schema';
import { N, obj, str, type Json } from '../builtinToolSchema';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { argPatch, patchId, PATCH_BOOL, patchStr, queryPath } from '../builtinToolPatch';
import { projectFileRoute, projectFilesRoute, readOptionalProjectFile, readProjectFile, writeProjectFile } from '../projectFileRoute';
import { routeReplayTool } from './toolFactories';

export const PLATFORM_TOOLS: BuiltinTool[] = [
  // ---- Integrations (write twins of the existing integrations.create_credential) ----
  // Web cap names are integrations.create/update/remove; ported under those exact names
  // so the web exclude matches (replays the same /api/integrations routes).
  routeReplayTool({ ...definitions['integrations.create'], method: 'POST', path: '/api/integrations', body: (a) => ({ provider: str(a.provider), name: str(a.name), baseUrl: a.baseUrl != null ? str(a.baseUrl) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined, credentials: (a.credentials ?? {}) as Json }) }),
  routeReplayTool({ ...definitions['integrations.update'], method: 'PATCH', path: (a) => `/api/integrations/${encodeURIComponent(str(a.id))}`, body: (a) => argPatch(a, { name: patchStr, baseUrl: patchStr, isEnabled: PATCH_BOOL }) }),
  routeReplayTool({ ...definitions['integrations.remove'], method: 'DELETE', path: (a) => `/api/integrations/${encodeURIComponent(str(a.id))}` }),

  // ---- Repos: list_pull_requests already exists above; add the project-default toggle is also above.
  // (No additional repos caps to port — all are already in the catalog.)

  // ---- Board connections (trigger external sync) ----
  routeReplayTool({ ...definitions['board_connections.sync'], method: 'POST', path: (a) => `/api/board-connections/${encodeURIComponent(str(a.id))}/sync` }),

  // ---- Project files (R2-backed; save uses a raw text/plain body) ----
  routeReplayTool({ ...definitions['project_files.list'], method: 'GET', path: (a) => projectFilesRoute(idArg(a.projectId, 'projectId')) }),
  {
    ...definitions['project_files.read'],
    run: async (ctx, a) => {
      const projectId = idArg(a.projectId, 'projectId');
      return a.optional === true
        ? readOptionalProjectFile(ctx, projectId, str(a.path))
        : readProjectFile(ctx, projectId, str(a.path));
    },
  },
  { ...definitions['project_files.save'], run: async (ctx, a) => writeProjectFile(ctx, idArg(a.projectId, 'projectId'), str(a.path), a.content) },
  routeReplayTool({ ...definitions['project_files.delete'], method: 'DELETE', path: (a) => projectFileRoute(idArg(a.projectId, 'projectId'), str(a.path)) }),

  // ---- Projects: key availability check ----
  routeReplayTool({ ...definitions['projects.check_key'], method: 'GET', path: (a) => `/api/projects/check-key?key=${encodeURIComponent(str(a.key).trim().toUpperCase())}` }),

  // ---- Repo analysis (run the Architect on a project; writes a PRD) ----
  routeReplayTool({ ...definitions['repo_analysis.start'], method: 'POST', path: (a) => `/api/repo-analysis/projects/${idArg(a.projectId, 'projectId')}/architect`, body: () => ({}) }),

  // ---- Analytics ----
  routeReplayTool({ ...definitions['analytics.activity_calendar'], method: 'GET', path: (a) => queryPath('/api/analytics/activity-calendar', a, { from: patchStr, to: patchStr, contributorId: patchId }) }),
  routeReplayTool({ ...definitions['analytics.sync_agents'], method: 'POST', path: '/api/analytics/sync-agents', body: () => ({}) }),

  // ---- Tasks: the assignable team roster (humans + cloud agents) ----
  // The `/api/tasks/assignees` route returns HUMANS only by design (the frontend picker
  // composes agents client-side from /workforce/agents/mine — see listWorkforceDirectory).
  // The Brain/@agent loop has no such client-side merge, so this tool assembles the FULL
  // roster server-side: tenant members + the tenant's cloud agents (ide_agents), each with
  // its real ref. This is what stops an agent inventing a fake assignee ref — every ref it
  // hands to tasks.create/tasks.update comes from here.
  // ── task precedence (the SEQUENCE half of a plan) ─────────────────────────
  // `task_dependencies` (0121) has had a validating write path since it shipped, but
  // no tool exposed it — so an agent could describe an order in prose and never record
  // it, and the planning spine had a hierarchy with no sequence in it. These three
  // close that: they replay the same REST routes a human's dependency editor uses, so
  // the DAG/cycle/cross-project guards apply identically to an agent.
  routeReplayTool({
    ...definitions['tasks.dependencies'],
    method: 'GET', path: (a) => `/api/tasks/dependencies?project=${idArg(a.projectId, 'projectId')}`,
  }),
  routeReplayTool({
    ...definitions['tasks.add_dependency'],
    parameters: obj({ taskId: N, predecessorTaskId: N, depType: { type: 'string', enum: [...DEP_TYPES] } }, ['taskId', 'predecessorTaskId']),
    method: 'POST', path: (a) => `/api/tasks/${idArg(a.taskId, 'taskId')}/dependencies`, body: (a) => ({
      predecessorTaskId: idArg(a.predecessorTaskId, 'predecessorTaskId'),
      ...(a.depType != null ? { depType: str(a.depType) } : {}),
    }),
  }),
  routeReplayTool({
    ...definitions['tasks.remove_dependency'],
    method: 'DELETE', path: (a) => `/api/tasks/dependencies/${idArg(a.id, 'id')}`,
  }),
  {
    ...definitions['tasks.assignees'],
    run: async (ctx, a) => {
      const projectId = a.projectId != null ? idArg(a.projectId, 'projectId') : null;
      const humansRes = (await replayRoute(ctx, 'GET', '/api/tasks/assignees')) as { members?: { id: string; name: string }[] };
      const agentRows = await ctx.db
        .select({ id: ideAgents.id, name: ideAgents.name, title: ideAgents.title, builtinKind: ideAgents.builtinKind, status: ideAgents.status, projectId: ideAgents.projectId })
        .from(ideAgents)
        .where(and(eq(ideAgents.tenantId, ctx.tenantId), eq(ideAgents.status, 'active')))
        .limit(200);
      // Explicit project→agent role assignments (mig 0281) mark project-staffed agents.
      const assignedRefs = projectId != null
        ? new Set(
            (await ctx.db
              .select({ ref: projectRoleAssignments.assigneeRef })
              .from(projectRoleAssignments)
              .where(and(eq(projectRoleAssignments.tenantId, ctx.tenantId), eq(projectRoleAssignments.projectId, projectId), eq(projectRoleAssignments.assigneeKind, 'agent')))
              .limit(200)).map((r) => String(r.ref)),
          )
        : new Set<string>();
      const agents = agentRows.map((r) => ({
        ref: String(r.id),
        name: r.name,
        role: r.title ?? r.builtinKind ?? null,
        builtinKind: r.builtinKind ?? null,
        status: r.status,
        scope: r.projectId != null ? 'project' : 'tenant',
        assignedToProject: projectId != null && (r.projectId === projectId || assignedRefs.has(String(r.id))),
      }));
      return { humans: humansRes.members ?? [], agents };
    },
  },

  // ---- Kanban: role sign-off (the reviewer round-trip, first-class for agents) ----
  routeReplayTool({ ...definitions['kanban.signoff'], method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/signoff`, body: (a, ctx) => ({ roleKey: str(a.roleKey), laneKey: a.laneKey != null ? str(a.laneKey) : undefined, verdict: ['approved', 'changes_requested', 'waived', 'delegated'].includes(String(a.verdict)) ? str(a.verdict) : 'approved', summary: a.summary != null ? str(a.summary) : undefined, waiveReason: a.waiveReason != null ? str(a.waiveReason) : undefined, contribution: a.contribution != null && typeof a.contribution === 'object' ? a.contribution : undefined, memberKind: 'agent', memberRef: a.memberRef != null ? str(a.memberRef) : (ctx.userId ?? undefined) }) }),
  routeReplayTool({ ...definitions['kanban.audit'], method: 'GET', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/audit` }),
  routeReplayTool({ ...definitions['kanban.handoff'], method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/handoff`, body: (a) => ({ fromLane: str(a.fromLane), toLane: str(a.toLane) }) }),
  routeReplayTool({ ...definitions['kanban.participants'], method: 'GET', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants` }),
  routeReplayTool({ ...definitions['kanban.accountability'], method: 'GET', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/accountability` }),
  routeReplayTool({ ...definitions['kanban.assess_resource'], method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants`, body: (a) => ({ roleKey: str(a.roleKey), responsibility: a.responsibility != null ? str(a.responsibility) : undefined, stageKey: a.stageKey != null ? str(a.stageKey) : undefined, note: a.note != null ? str(a.note) : undefined }) }),
  routeReplayTool({ ...definitions['kanban.assign_participant'], method: 'PATCH', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants/assign`, body: (a) => ({ roleKey: str(a.roleKey), assigneeRef: str(a.assigneeRef), assigneeKind: str(a.assigneeKind) }) }),
  routeReplayTool({ ...definitions['kanban.remove_participant'], method: 'DELETE', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants/${encodeURIComponent(str(a.participantId))}` }),
  routeReplayTool({ ...definitions['kanban.coordinate'], method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/coordinate`, body: () => ({}) }),
  routeReplayTool({ ...definitions['kanban.materialize_work_items'], method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants/materialize`, body: () => ({}) }),
];
