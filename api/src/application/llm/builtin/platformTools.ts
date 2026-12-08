/**
 * platform built-in tools — the `platform` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq } from 'drizzle-orm';
import { DEP_TYPES } from '../../task/taskDependencies';
import { ideAgents, projectRoleAssignments } from '../../../infrastructure/database/schema';
import { B, N, obj, S, str, type Json } from '../builtinToolSchema';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { argPatch, patchId, PATCH_BOOL, patchStr, queryPath } from '../builtinToolPatch';
import { routeReplayTool } from './toolFactories';

export const PLATFORM_TOOLS: BuiltinTool[] = [
  // ---- Integrations (write twins of the existing integrations.create_credential) ----
  // Web cap names are integrations.create/update/remove; ported under those exact names
  // so the web exclude matches (replays the same /api/integrations routes).
  routeReplayTool({ tool: 'integrations.create', mutates: true, description: 'Store an integration credential (GitHub/GitLab/Jira/etc).', parameters: obj({ provider: { type: 'string', enum: ['github', 'gitlab', 'bitbucket', 'jira', 'confluence', 'freshservice'] }, name: S, baseUrl: S, projectId: N, credentials: obj({}) }, ['provider', 'name', 'credentials']), method: 'POST', path: '/api/integrations', body: (a) => ({ provider: str(a.provider), name: str(a.name), baseUrl: a.baseUrl != null ? str(a.baseUrl) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined, credentials: (a.credentials ?? {}) as Json }) }),
  routeReplayTool({ tool: 'integrations.update', mutates: true, description: 'Update an integration credential.', parameters: obj({ id: S, name: S, baseUrl: S, isEnabled: B }, ['id']), method: 'PATCH', path: (a) => `/api/integrations/${encodeURIComponent(str(a.id))}`, body: (a) => argPatch(a, { name: patchStr, baseUrl: patchStr, isEnabled: PATCH_BOOL }) }),
  routeReplayTool({ tool: 'integrations.remove', mutates: true, description: 'Delete an integration credential.', parameters: obj({ id: S }, ['id']), method: 'DELETE', path: (a) => `/api/integrations/${encodeURIComponent(str(a.id))}` }),

  // ---- Repos: list_pull_requests already exists above; add the project-default toggle is also above.
  // (No additional repos caps to port — all are already in the catalog.)

  // ---- Board connections (trigger external sync) ----
  routeReplayTool({ tool: 'board_connections.sync', mutates: true, description: 'Trigger a sync for an external board connection.', parameters: obj({ id: S }, ['id']), method: 'POST', path: (a) => `/api/board-connections/${encodeURIComponent(str(a.id))}/sync` }),

  // ---- Project files (R2-backed; save uses a raw text/plain body) ----
  routeReplayTool({ tool: 'project_files.list', mutates: false, description: 'List files in a project.', parameters: obj({ projectId: N }, ['projectId']), method: 'GET', path: (a) => `/api/projects/${idArg(a.projectId, 'projectId')}/files` }),
  routeReplayTool({ tool: 'project_files.read', mutates: false, description: 'Read a project file’s content.', parameters: obj({ projectId: N, path: S }, ['projectId', 'path']), method: 'GET', path: (a) => `/api/projects/${idArg(a.projectId, 'projectId')}/files/${str(a.path).split('/').map(encodeURIComponent).join('/')}` }),
  { tool: 'project_files.save', mutates: true, description: 'Create or overwrite a project file.', parameters: obj({ projectId: N, path: S, content: { type: 'string', minLength: 0, description: 'The full file text; "" writes an empty file.' } }, ['projectId', 'path', 'content']), run: (ctx, a) => replayRoute(ctx, 'PUT', `/api/projects/${idArg(a.projectId, 'projectId')}/files/${str(a.path).split('/').map(encodeURIComponent).join('/')}`, undefined, { rawText: str(a.content) }) },
  routeReplayTool({ tool: 'project_files.delete', mutates: true, description: 'Delete a project file.', parameters: obj({ projectId: N, path: S }, ['projectId', 'path']), method: 'DELETE', path: (a) => `/api/projects/${idArg(a.projectId, 'projectId')}/files/${str(a.path).split('/').map(encodeURIComponent).join('/')}` }),

  // ---- Projects: key availability check ----
  routeReplayTool({ tool: 'projects.check_key', mutates: false, description: 'Check whether a project key (prefix) is available.', parameters: obj({ key: S }, ['key']), method: 'GET', path: (a) => `/api/projects/check-key?key=${encodeURIComponent(str(a.key).trim().toUpperCase())}` }),

  // ---- Repo analysis (run the Architect on a project; writes a PRD) ----
  routeReplayTool({ tool: 'repo_analysis.start', mutates: true, description: 'Run the Architect: create an architecture-analysis task on a project and start it. The result is written back as a PRD. Requires a repo mapped to the project.', parameters: obj({ projectId: N }, ['projectId']), method: 'POST', path: (a) => `/api/repo-analysis/projects/${idArg(a.projectId, 'projectId')}/architect`, body: () => ({}) }),

  // ---- Analytics ----
  routeReplayTool({ tool: 'analytics.activity_calendar', mutates: false, description: 'Contributor activity calendar (humans + AI agents).', parameters: obj({ from: S, to: S, contributorId: N }), method: 'GET', path: (a) => queryPath('/api/analytics/activity-calendar', a, { from: patchStr, to: patchStr, contributorId: patchId }) }),
  routeReplayTool({ tool: 'analytics.sync_agents', mutates: true, description: 'Refresh AI-agent contributor data.', parameters: obj({}), method: 'POST', path: '/api/analytics/sync-agents', body: () => ({}) }),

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
    tool: 'tasks.dependencies', mutates: false,
    description: 'List every precedence edge in a project as { dependencies:[{id,predecessorTaskId,successorTaskId,depType}] }. An edge means predecessor MUST FINISH before successor starts — this is what the planning spine and Gantt draw as sequence. Read it before adding edges so you do not duplicate one.',
    parameters: obj({ projectId: N }, ['projectId']),
    method: 'GET', path: (a) => `/api/tasks/dependencies?project=${idArg(a.projectId, 'projectId')}`,
  }),
  routeReplayTool({
    tool: 'tasks.add_dependency', mutates: true,
    description: 'Record that one ticket must finish before another can start: predecessorTaskId BLOCKS taskId. This is how a plan\'s ORDER becomes data — without an edge, "do B after A" exists only in prose and no surface can show or enforce it. Both tickets must be in the SAME project. Rejected (400) if it would create a cycle, so the graph stays a DAG. depType defaults to finish_to_start; the others mirror standard PM scheduling relations.',
    parameters: obj({ taskId: N, predecessorTaskId: N, depType: { type: 'string', enum: [...DEP_TYPES] } }, ['taskId', 'predecessorTaskId']),
    method: 'POST', path: (a) => `/api/tasks/${idArg(a.taskId, 'taskId')}/dependencies`, body: (a) => ({
      predecessorTaskId: idArg(a.predecessorTaskId, 'predecessorTaskId'),
      ...(a.depType != null ? { depType: str(a.depType) } : {}),
    }),
  }),
  routeReplayTool({
    tool: 'tasks.remove_dependency', mutates: true,
    description: 'Remove one precedence edge by its id (from tasks.dependencies). Use when the sequence was wrong or the work was re-planned — never to work around a cycle rejection, which means the intended order is contradictory.',
    parameters: obj({ id: N }, ['id']),
    method: 'DELETE', path: (a) => `/api/tasks/dependencies/${idArg(a.id, 'id')}`,
  }),
  {
    tool: 'tasks.assignees', mutates: false,
    description: 'List the FULL team a task can be assigned to — humans AND cloud agents in ONE roster. Returns { humans:[{ref,name}], agents:[{ref,name,role,builtinKind,status,scope,assignedToProject}] }. An agent "ref" is its ide_agents id: set it as `assignedAgentRef` on tasks.create/tasks.update to hand work to that agent (use a human ref as the task\'s assigneeId for a person). Pass projectId to mark which agents are staffed to that project (assignedToProject=true) and prefer those. NEVER invent an assignee/agent ref — only use refs returned by this tool.',
    parameters: obj({ projectId: N }),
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
  routeReplayTool({ tool: 'kanban.signoff', mutates: true, description: 'Record a role SIGN-OFF on a ticket as a reviewer acting AS a role (satisfies a lane\'s role/review requirement so the audit clears and the swimlane can advance). verdict "approved" (default), "changes_requested", "waived", or "delegated" (waive/delegate need a reason). ALWAYS pass `contribution` linking the actual work (executionId, prUrl, diffFiles, prdRevision, toolRunId) — an approval with no linked contribution is itself an audit finding. memberKind defaults to "agent" (you), memberRef to your agent id.', parameters: obj({ taskId: N, roleKey: S, laneKey: S, verdict: { type: 'string', enum: ['approved', 'changes_requested', 'waived', 'delegated'] }, summary: S, memberRef: S, waiveReason: S, contribution: { type: 'object' } }, ['taskId', 'roleKey']), method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/signoff`, body: (a, ctx) => ({ roleKey: str(a.roleKey), laneKey: a.laneKey != null ? str(a.laneKey) : undefined, verdict: ['approved', 'changes_requested', 'waived', 'delegated'].includes(String(a.verdict)) ? str(a.verdict) : 'approved', summary: a.summary != null ? str(a.summary) : undefined, waiveReason: a.waiveReason != null ? str(a.waiveReason) : undefined, contribution: a.contribution != null && typeof a.contribution === 'object' ? a.contribution : undefined, memberKind: 'agent', memberRef: a.memberRef != null ? str(a.memberRef) : (ctx.userId ?? undefined) }) }),
  routeReplayTool({ tool: 'kanban.audit', mutates: false, description: 'Get a ticket\'s role/diagnostic coverage audit (which required lane checks are satisfied vs missing).', parameters: obj({ taskId: N }, ['taskId']), method: 'GET', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/audit` }),
  routeReplayTool({ tool: 'kanban.handoff', mutates: true, description: 'Record a handoff between two configured lanes on a ticket. Appends an audit entry only. Does not move the ticket, sign off, or dispatch another agent.', parameters: obj({ taskId: N, fromLane: S, toLane: S }, ['taskId', 'fromLane', 'toLane']), method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/handoff`, body: (a) => ({ fromLane: str(a.fromLane), toLane: str(a.toLane) }) }),
  routeReplayTool({ tool: 'kanban.participants', mutates: false, description: 'Get a ticket\'s Participation Manifest — every required role, its resolved assignee, and its state (pending/assigned/in_progress/completed/changes_requested/waived/unstaffed). An `unstaffed` row is a RESOURCE GAP (no capable resource available).', parameters: obj({ taskId: N }, ['taskId']), method: 'GET', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants` }),
  routeReplayTool({ tool: 'kanban.accountability', mutates: false, description: 'Get a ticket\'s Accountability Report — per required role: Who signed, When, Verdict, Comments, and the linked Contribution — plus gaps (unstaffed/unsigned roles, sign-offs with no contribution, waivers) and %-complete.', parameters: obj({ taskId: N }, ['taskId']), method: 'GET', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/accountability` }),
  routeReplayTool({ tool: 'kanban.assess_resource', mutates: true, description: 'RESOURCE ASSESSMENT — add a role the ticket needs beyond the template (e.g. designer, security). It becomes a required manifest participant that must execute + sign off; if no capable resource is available it is flagged as a resource gap. responsibility defaults to "owner".', parameters: obj({ taskId: N, roleKey: S, responsibility: { type: 'string', enum: ['owner', 'reviewer', 'contributor'] }, stageKey: S, note: S }, ['taskId', 'roleKey']), method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants`, body: (a) => ({ roleKey: str(a.roleKey), responsibility: a.responsibility != null ? str(a.responsibility) : undefined, stageKey: a.stageKey != null ? str(a.stageKey) : undefined, note: a.note != null ? str(a.note) : undefined }) }),
  routeReplayTool({ tool: 'kanban.assign_participant', mutates: true, description: 'Assign or reassign an agent/user to an EXISTING ticket Participation Manifest role. Replaces the current assignee rather than creating a duplicate participant, and resets the role to assigned so the new assignee must provide fresh evidence.', parameters: obj({ taskId: N, roleKey: S, assigneeRef: S, assigneeKind: { type: 'string', enum: ['agent', 'user'] } }, ['taskId', 'roleKey', 'assigneeRef', 'assigneeKind']), method: 'PATCH', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants/assign`, body: (a) => ({ roleKey: str(a.roleKey), assigneeRef: str(a.assigneeRef), assigneeKind: str(a.assigneeKind) }) }),
  routeReplayTool({ tool: 'kanban.remove_participant', mutates: true, description: 'Remove one specific Participation Manifest slot by participant id. Required-role safeguards reject removal when it would leave the ticket without its sole required responsibility.', parameters: obj({ taskId: N, participantId: S }, ['taskId', 'participantId']), method: 'DELETE', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants/${encodeURIComponent(str(a.participantId))}` }),
  routeReplayTool({ tool: 'kanban.coordinate', mutates: true, description: 'Run the ticket Coordinator now: ensure its template manifest exists and dispatch the next required role-capable participant. The ticket assignee coordinates; producers do the scoped work.', parameters: obj({ taskId: N }, ['taskId']), method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/coordinate`, body: () => ({}) }),
  routeReplayTool({ tool: 'kanban.materialize_work_items', mutates: true, description: 'Create one assigned child task per staffed ROLE in the ticket manifest (a role required in several stages still gets ONE child; an existing child is reused, never duplicated). Call after resource assessment so delivery scope rolls up to the parent ticket and every required resource has explicit work. Call it on the parent ticket: on a ticket that is itself a fan-out child it creates nothing and returns { created: 0, skipped: "fanout_child", reason }.', parameters: obj({ taskId: N }, ['taskId']), method: 'POST', path: (a) => `/api/kanban/tasks/${idArg(a.taskId, 'taskId')}/participants/materialize`, body: () => ({}) }),
];
