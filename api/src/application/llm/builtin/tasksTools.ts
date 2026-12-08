/**
 * tasks built-in tools — the `tasks` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { integrationCredentialSecret } from '../../integrations/integrationCredentialSecret';
import { and, eq, desc, inArray, sql } from 'drizzle-orm';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { findNearDuplicateByTitle } from '@builderforce/agent-tools';
import { TASK_BULK_TOOLS } from '../taskBulkToolCatalog';
import { readTicketPendingChanges } from '../../task/ticketPendingChangesPort';
import { decideTicketPendingChanges } from '../../task/ticketPendingChanges';
import { summarizeTaskActivity } from '../../task/taskActivity';
import { buildTaskProgressBreakdown, normalizeTaskPrState } from '../../task/taskProgressBreakdown';
import { resolveDefaultCreateTaskAssignee } from '../../task/resolveCreateTaskAssignee';
import { TicketParticipantsService } from '../../kanban/ticketParticipants';
import { TaskPriority, TaskType } from '../../../domain/shared/types';
import { pullRequests, taskFileChanges, tasks, executions } from '../../../infrastructure/database/schema';
import { B, N, obj, S, str } from '../builtinToolSchema';
import { getTenantTask, resolveTenantTask, type BuiltinTool } from '../builtinToolContext';
import { maskSecurityTasks } from '../builtinTaskVisibility';
import { idArg, syncIdField } from '../builtinToolIds';
import { publishProjectStaffingChanged } from '../../swimlane/boardChangePublisher';
import { readManagerRefOrNull, userRowExists } from './shared';
import { fireLaneAutoRun, fireAgentAssignmentHandoff } from './laneAutoRun';

export const TASKS_TOOLS: BuiltinTool[] = [
  // ---- Tasks ----
  // tasks.list (SQL-filtered), tasks.archive_many and tasks.archive_where (taskBulkToolCatalog.ts)
  ...TASK_BULK_TOOLS,
  { tool: 'tasks.get', mutates: false, description: 'Get a task by id, including implementer activity and stale-delivery evidence. If the numeric id is missing, a ticket whose title starts with `#<id>:` (or `#<id> `) in this workspace is returned instead.', parameters: obj({ id: N }, ['id']), run: async (ctx, a) => {
    const resolved = await resolveTenantTask(ctx, idArg(a.id, 'id'));
    const plain = resolved.toPlain() as unknown as Record<string, unknown>;
    const id = Number(plain.id);
    // A SECURITY ticket is returned MASKED (restricted: true) for a caller without
    // clearance — surfaced, not hidden. Same shared gate as the board.
    const [masked] = await maskSecurityTasks(ctx, [plain]);
    const visible = masked ?? plain;
    if (visible.restricted === true) return visible;

    const executionRows = await ctx.db
      .select({
        id: executions.id,
        agentRef: executions.cloudAgentRef,
        payload: executions.payload,
        status: executions.status,
        produced: executions.produced,
        createdAt: executions.createdAt,
        completedAt: executions.completedAt,
        total: sql<number>`count(*) over()`.mapWith(Number),
      })
      .from(executions)
      .where(and(eq(executions.tenantId, ctx.tenantId), eq(executions.taskId, id)))
      .orderBy(desc(executions.createdAt))
      .limit(250);
    const executionIds = executionRows.map((row) => row.id);
    const fileRows = executionIds.length ? await ctx.db
      .select({ executionId: taskFileChanges.executionId, path: taskFileChanges.path })
      .from(taskFileChanges)
      .where(and(
        eq(taskFileChanges.tenantId, ctx.tenantId),
        eq(taskFileChanges.taskId, id),
        inArray(taskFileChanges.executionId, executionIds),
      )) : [];
    const [coderCode] = await ctx.db
      .select({ id: taskFileChanges.id })
      .from(taskFileChanges)
      .innerJoin(executions, and(
        eq(executions.id, taskFileChanges.executionId),
        eq(executions.tenantId, ctx.tenantId),
      ))
      .where(and(
        eq(taskFileChanges.tenantId, ctx.tenantId),
        eq(taskFileChanges.taskId, id),
        sql`${executions.payload} ~* ${'"(actAsRole|roleKey|role)"\\s*:\\s*"[^"]*(coder|developer|engineer)[^"]*"'}`,
        sql`not (${taskFileChanges.path} ~* ${'(^|/)(prd\\.md|readme\\.md|roadmap\\.md|done\\.md)$|(^|/)(specs|docs)(/|$)|\\.mdx?$'})`,
      ))
      .limit(1);
    const [pr] = await ctx.db
      .select({ id: pullRequests.id, status: pullRequests.status, buildStatus: pullRequests.buildStatus })
      .from(pullRequests)
      .where(and(eq(pullRequests.tenantId, ctx.tenantId), eq(pullRequests.taskId, id)))
      .orderBy(desc(pullRequests.updatedAt))
      .limit(1);
    const childRows = await ctx.db
      .select({ status: tasks.status })
      .from(tasks)
      .where(scopedToTenant(tasks, ctx.tenantId, eq(tasks.parentTaskId, id)));
    // WHERE THE TICKET'S CODE IS, as a property of the ticket. Without this a caller
    // asking "does this have pending changes?" had to enumerate branches in a shell and
    // correlate them back by name, which is what exhausted a VSIX run's context window.
    // Never throws and never degrades to a false "clean": no env, or a provider that
    // cannot be reached, both resolve to an explained `unknown`.
    const branch = typeof visible.gitBranch === 'string' ? visible.gitBranch : null;
    const pendingChanges = ctx.env
      ? await readTicketPendingChanges(ctx.env, ctx.db, integrationCredentialSecret(ctx.env), ctx.tenantId, { taskId: id, gitBranch: branch })
        .catch((error: unknown) => decideTicketPendingChanges({
          branch,
          defaultBranch: null,
          prState: normalizeTaskPrState(pr?.status),
          commits: { ok: false, code: 'provider_error', reason: error instanceof Error ? error.message : 'delivery state lookup failed' },
        }))
      : decideTicketPendingChanges({
        branch,
        defaultBranch: null,
        prState: normalizeTaskPrState(pr?.status),
        commits: { ok: false, code: 'unsupported', reason: 'the worker environment was not available to compare this branch against its base' },
      });

    return {
      ...visible,
      pendingChanges,
      progress: buildTaskProgressBreakdown({
        status: String(visible.status ?? ''),
        childStatuses: childRows.map((row) => row.status),
        codeDelivered: Boolean(coderCode),
        prStatus: pr?.status,
        buildStatus: pr?.buildStatus,
      }),
      activity: summarizeTaskActivity(String(visible.status ?? ''), executionRows, fileRows, Boolean(pr), {
        executionsCount: executionRows[0]?.total ?? 0,
        hasCoderCodeEver: Boolean(coderCode),
      }),
    };
  } },
  {
    tool: 'tasks.create', mutates: true,
    description: 'Create an ACCOUNTABLE ticket on a project board. The assignee is the ticket Coordinator/Manager (not necessarily its producer): pass exactly one of assignedUserId, assignedAgentRef, or assignedAgentHostId. If omitted, the project Delivery Manager is assigned, falling back to the requesting human. Creation also derives the board process-template participation manifest. AFTER creation, scope the required workforce with kanban.assess_resource for every role implied by the work, inspect kanban.accountability, and use kanban.materialize_work_items to create one child task per resource. Set taskType="epic" for a planning Epic, "gap" for missing follow-up work, "bug" for a defect report, or parentTaskId to nest under an Epic. An Epic is not an OKR. PLAN IT IN TIME: pass startDate AND dueDate (ISO dates) whenever the work has a known window — a ticket with neither is invisible on the planning spine, the Gantt and the calendar until the AI Manager back-fills one, and sequence between tickets belongs in tasks.add_dependency, not in prose. Idempotent by project + title, and the match is a NEAR-duplicate one: a rephrasing of a ticket already on the board ("Login redirect loop needs fixing" against "Fix login redirect loop") returns THAT ticket with `deduped:true` instead of filing a second one, so do not re-file work you already recorded — read the returned ticket and advance it. Reconciliation also repairs missing coordination/manifest data on the existing ticket. The result carries `autoRun: { dispatched, reason, detail }` when the created ticket landed in a lane that could start work — `dispatched:false` means no agent picked it up, so relay `detail` rather than implying work started.',
    parameters: obj({ projectId: N, title: S, description: S, priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] }, startDate: S, dueDate: S, taskType: { type: 'string', enum: ['task', 'epic', 'gap', 'bug'] }, parentTaskId: N, assignedUserId: S, assignedAgentRef: S, assignedAgentHostId: N }, ['projectId', 'title']),
    run: async (ctx, a) => {
      const title = str(a.title).trim(); if (!title) throw new Error('title is required');
      const projectId = idArg(a.projectId, 'projectId');
      // Idempotent create: a task with this title already on the board is returned
      // (flagged `deduped`) rather than duplicated — the caller (e.g. the Brain
      // reconciling a roadmap, often across retries) gets the existing id back.
      const existingTasks = (await ctx.tasks.listTasks(ctx.tenantId, projectId)) ?? [];
      const dupeTask = findNearDuplicateByTitle(title, existingTasks, (t) => (t.toPlain() as { title?: unknown }).title);
      const explicitAssignee = {
        assignedUserId: a.assignedUserId != null ? str(a.assignedUserId) : null,
        assignedAgentRef: a.assignedAgentRef != null ? str(a.assignedAgentRef) : null,
        assignedAgentHostId: a.assignedAgentHostId != null ? idArg(a.assignedAgentHostId, 'assignedAgentHostId') : null,
      };
      if ([explicitAssignee.assignedUserId, explicitAssignee.assignedAgentRef, explicitAssignee.assignedAgentHostId].filter((v) => v != null).length > 1) {
        throw new Error('A ticket must have exactly one Coordinator; pass only one assignee field.');
      }
      const hasExplicitAssignee = Object.values(explicitAssignee).some((v) => v != null);
      // Default path: Delivery Manager, else requesting human IF they exist in
      // `users`. A null/system managerRef or a dangling fallback id must insert
      // NULL — never a sentinel that trips tasks_assigned_user_id_fkey.
      const coordinator = hasExplicitAssignee
        ? explicitAssignee
        : await resolveDefaultCreateTaskAssignee({
            managerRef: await readManagerRefOrNull(ctx.db, ctx.tenantId, projectId, ctx.env),
            requestingUserId: ctx.userId,
            userExists: (id) => userRowExists(ctx.db, id),
          });
      if (dupeTask) {
        let reconciled = dupeTask;
        const plain = dupeTask.toPlain();
        if (!plain.assignedUserId && !plain.assignedAgentRef && plain.assignedAgentHostId == null) {
          reconciled = await ctx.tasks.updateTask(Number(plain.id), coordinator);
        }
        if (ctx.env) await new TicketParticipantsService(ctx.db).deriveManifest(ctx.env, ctx.tenantId, Number(plain.id));
        // Say WHY nothing was created. A bare `deduped:true` reads as a successful
        // create to a model mid-run, which is how a run ends up re-deriving the same
        // analysis instead of working the ticket it already filed — the reported
        // "duplicated the analysis twice and didn't fix them". Name the matched title
        // and the lane so the next move is obviously "advance this", not "file again".
        return {
          ...(reconciled.toPlain() as object),
          ...syncIdField(plain.id),
          deduped: true,
          dedupedOn: String(plain.title ?? ''),
          note: `This work is already tracked as ticket ${plain.id} ("${String(plain.title ?? '')}", status ${String(plain.status ?? 'unknown')}). Nothing was created. Do NOT re-analyse or re-file it — work THIS ticket (tasks.update to move its lane, tasks.add_comment to record findings).`,
        };
      }
      const created = await ctx.tasks.createTask({
        projectId,
        title,
        description: a.description != null ? str(a.description) : null,
        priority: a.priority != null ? (str(a.priority) as TaskPriority) : undefined,
        startDate: a.startDate != null ? str(a.startDate) : null,
        dueDate: a.dueDate != null ? str(a.dueDate) : null,
        taskType: a.taskType != null ? (str(a.taskType) as TaskType) : undefined,
        parentTaskId: a.parentTaskId != null ? idArg(a.parentTaskId, 'parentTaskId') : undefined,
        ...coordinator,
      }, ctx.tenantId);
      if (ctx.env) await new TicketParticipantsService(ctx.db).deriveManifest(ctx.env, ctx.tenantId, Number(created.id));
      // A ticket created straight into a staffed lane auto-runs, same as the board's
      // POST path (a create lands in the Backlog lane — fires only if that lane is staffed).
      const autoRun = await fireLaneAutoRun(ctx, created);
      // `syncId`: the ONE id field a caller reads (platform.md typed entity ids §5); `id` stays.
      const createdPlain = created.toPlain() as { id?: unknown };
      return { ...createdPlain, ...syncIdField(createdPlain.id), ...(autoRun ? { autoRun } : {}) };
    },
  },
  {
    tool: 'tasks.update', mutates: true,
    description: 'Update a task (title, description, status/lane, priority, startDate, dueDate, archived). Close a ticket by moving it to "done" or "cancelled"; archive it (archived: true) to take it off the board while keeping it recoverable (archived: false restores it) — prefer archiving over tasks.delete.startDate/dueDate are ISO dates that place the ticket on the planning spine, Gantt and calendar; pass null to UN-schedule. Reclassify with taskType, re-parent under an Epic with parentTaskId (null to detach), or (re)assign via exactly one of assignedUserId/assignedAgentRef/assignedAgentHostId (null unassigns). Omitted fields are left untouched. When a lane move or a (re)assignment could start work, the result carries `autoRun: { dispatched, reason, detail, agentRef, runNowCandidate? }` — the autonomy verdict. ALWAYS read it: `dispatched:false` means NO agent started, so report `detail` to the user instead of claiming work has begun.',
    parameters: obj({ id: N, title: S, description: S, status: S, priority: S, startDate: { type: ['string', 'null'] }, dueDate: { type: ['string', 'null'] }, archived: B, taskType: { type: 'string', enum: ['task', 'epic'] }, parentTaskId: { type: ['number', 'null'] }, assignedUserId: { type: ['string', 'null'] }, assignedAgentRef: { type: ['string', 'null'] }, assignedAgentHostId: { type: ['number', 'null'] } }, ['id']),
    run: async (ctx, a) => {
      // tenant-scope guard (service.updateTask doesn't check) + capture the prior
      // lane AND owner so the autonomous triggers fire only on a genuine lane change /
      // a genuine reassignment.
      const before = await getTenantTask(ctx, idArg(a.id, 'id'));
      const beforePlain = before.toPlain();
      const previousAgentRef = beforePlain.assignedAgentRef ?? null;
      const updated = await ctx.tasks.updateTask(idArg(a.id, 'id'), {
        title: a.title != null ? str(a.title) : undefined,
        description: a.description != null ? str(a.description) : undefined,
        status: a.status != null ? str(a.status) : undefined,
        priority: a.priority != null ? (str(a.priority) as TaskPriority) : undefined,
        // null is the authoritative UN-schedule (clears the column), undefined leaves it.
        startDate: a.startDate !== undefined ? (a.startDate === null ? null : str(a.startDate)) : undefined,
        dueDate: a.dueDate !== undefined ? (a.dueDate === null ? null : str(a.dueDate)) : undefined,
        archived: typeof a.archived === 'boolean' ? a.archived : undefined,
        taskType: a.taskType != null ? (str(a.taskType) as TaskType) : undefined,
        parentTaskId: a.parentTaskId !== undefined ? (a.parentTaskId === null ? null : idArg(a.parentTaskId, 'parentTaskId')) : undefined,
        assignedUserId: a.assignedUserId !== undefined ? (a.assignedUserId === null ? null : str(a.assignedUserId)) : undefined,
        assignedAgentRef: a.assignedAgentRef !== undefined ? (a.assignedAgentRef === null ? null : str(a.assignedAgentRef)) : undefined,
        assignedAgentHostId: a.assignedAgentHostId !== undefined ? (a.assignedAgentHostId === null ? null : idArg(a.assignedAgentHostId, 'assignedAgentHostId')) : undefined,
      });
      // An owner change must reach the board's live room (the REST route publishes; this
      // path did not), so the agent chips and ticket cards refetch.
      if (a.assignedUserId !== undefined || a.assignedAgentRef !== undefined || a.assignedAgentHostId !== undefined) {
        await publishProjectStaffingChanged(ctx.env, ctx.tenantId, (updated.toPlain() as { projectId?: number }).projectId);
      }
      // The ticket may have just entered a new lane, or gained a NEW cloud-agent owner
      // (itself a "go"): ONE trigger decision for the write (AS the lane agent, or the
      // owner via the fallback; the ticket's own assignee is left untouched).
      const autoRun = await fireLaneAutoRun(ctx, updated, beforePlain);
      // Assignment → chat handoff: bring a NEW cloud-agent owner into the ticket's
      // linked chats (the MCP path used to skip this, so a dev agent assigned by the
      // Brain never joined the conversation).
      await fireAgentAssignmentHandoff(ctx, updated, previousAgentRef);
      // REPORT the autonomy verdict: the trigger is best-effort and backgrounded, so the
      // result used to say nothing about whether work actually started — a caller that
      // moved seven tickets to a coder was told each write succeeded while every
      // dispatch was declined.
      return { ...(updated.toPlain() as object), ...(autoRun ? { autoRun } : {}) };
    },
  },
  { tool: 'tasks.delete', mutates: true, description: 'Permanently delete a task — it cannot be recovered. Only when the user explicitly asked to delete; otherwise archive it with tasks.update { archived: true }.', parameters: obj({ id: N }, ['id']), run: async (ctx, a) => { await getTenantTask(ctx, idArg(a.id, 'id')); await ctx.tasks.deleteTask(idArg(a.id, 'id')); return { deleted: idArg(a.id, 'id') }; } },
  { tool: 'tasks.move', mutates: true, description: 'Move a task to another project board (re-keys it).', parameters: obj({ id: N, projectId: N }, ['id', 'projectId']), run: (ctx, a) => ctx.tasks.moveTask(idArg(a.id, 'id'), idArg(a.projectId, 'projectId'), ctx.tenantId).then((t) => t.toPlain()) },
];
