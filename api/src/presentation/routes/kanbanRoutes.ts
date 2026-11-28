/**
 * Agentic Workforce Kanban routes — /api/kanban
 *
 * Job-role taxonomy, kanban templates (built-in + tenant + marketplace),
 * apply-template-to-project, recommended roster, and per-ticket role/diagnostic
 * auditing.
 *
 * ── WHO MAY WRITE ────────────────────────────────────────────────────────────
 * Reads are open to any member. Writes split in two, and the split is the point:
 *
 *   • WORKSPACE CONFIGURATION — the role catalog, role assignments, board templates
 *     and apply-template — requires MANAGER. These change how every ticket on every
 *     board behaves.
 *   • PER-TICKET COORDINATION — coordinate, resource assessment, staff/unstaff a
 *     manifest role, materialize work items — goes through `coordinationGate`
 *     (application/kanban/coordinationGate.ts): DEVELOPER by default, MANAGER only
 *     when the project opted in (`coordinationRequiresManager`, migration 1177).
 *     Staffing the ticket you are about to work on is working-team work, and the flat
 *     manager demand it replaces refused a workspace's own owner.
 */
import { Hono, type Context } from 'hono';
import { eq } from 'drizzle-orm';
import { authMiddleware, isManager, requestActor, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import { projects, tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { HonoEnv, Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { JobRoleService } from '../../application/kanban/jobRoleService';
import { KanbanTemplateService } from '../../application/kanban/kanbanTemplateService';
import { TemplateLicenceRequiredError, licenceRequiredBody } from '../../application/kanban/templateEntitlement';
import { RosterService } from '../../application/kanban/rosterService';
import { RoleAssignmentService } from '../../application/kanban/roleAssignmentService';
import { TicketAuditService, type SignoffVerdict } from '../../application/audit/ticketAuditService';
import { TicketParticipantsService } from '../../application/kanban/ticketParticipants';
import { isAgentRefRoleCapable, humanIsRoleCapable, resolveMemberDisplayName } from '../../application/kanban/roleCapability';
import { BUILTIN_ROLES } from '../../application/kanban/roleCatalog';
import { loadAssignableWorkforce, assignableWorkforceCacheKey } from '../../application/kanban/assignableWorkforce';
import { loadAssigneeProfiles, assigneeProfilesCacheKey } from '../../application/kanban/assigneeProfiles';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { recordActivity, cloudAgentActor, hostAgentActor, resolveHumanActor } from '../../application/activity/activityLog';
import { coordinateTicket } from '../../application/manager/coordinateTicket';
import { onReviewerVerdict } from '../../application/kanban/onReviewerVerdict';
import { coordinationGate } from '../../application/kanban/coordinationGate';
import { recordExplicitTicketHandoff } from '../../application/kanban/recordTicketHandoff';
import { buildRuntimeService } from '../../buildRuntimeService';
import { bulkCreateScope } from '../../application/task/TaskService';
import { runInRequestScope } from '../../application/shared/requestScope';
import { parseBody, z } from './requestBody';

// ── Bodies ───────────────────────────────────────────────────────────────────
// Role, assignment and template bodies are handed to their services, which own
// the "X is required" sentences. A required string the service refuses blank
// defaults to '' here, so a missing one still gets the service's own sentence;
// vocabularies the services store as-is are checked here. Lane fields the columns
// default (`is_terminal`, `gate`, `requirement_gate`, `is_required`, `position`)
// take those same defaults when absent, exactly as the insert used to.

const DISCIPLINE = z.enum(['engineering', 'product', 'design', 'qa', 'devops', 'data', 'security', 'other']);
const RESPONSIBILITY = z.enum(['owner', 'reviewer', 'contributor']);
const TEMPLATE_VISIBILITY = z.enum(['private', 'tenant', 'public']);
const HandoffBody = z.object({
  fromLane: z.string().trim().min(1).max(64),
  toLane: z.string().trim().min(1).max(64),
});

/** `JobRoleWrite` — create refuses a blank name; update ignores one. */
const JobRoleBody = z.object({
  name: z.string().default(''),
  key: z.string().optional(),
  description: z.string().optional(),
  discipline: DISCIPLINE.optional(),
  color: z.string().optional(),
  icon: z.string().optional(),
});

/** `RoleAssignmentWrite`. */
const RoleAssignmentBody = z.object({
  roleKey: z.string().default(''),
  assigneeKind: z.enum(['agent', 'human', 'hire']),
  assigneeRef: z.string().default(''),
  assigneeName: z.string().nullish(),
  projectId: z.number().nullish(),
});

/** `LaneRequirement` — an absent position is the requirement's index, as `writeLanes` did. */
const LaneRequirementBody = z.object({
  kind: z.enum(['role', 'diagnostic', 'review']),
  ref: z.string(),
  responsibility: RESPONSIBILITY.optional(),
  isRequired: z.boolean().default(true),
  description: z.string().optional(),
  position: z.number().optional(),
  ticketType: z.string().nullish(),
  quorum: z.number().nullish(),
  condition: z.enum(['is_security', 'has_ui_change', 'is_data_change', 'has_pr']).nullish(),
});

/** `TemplateLane` — an absent position is the lane's index, as `writeLanes` did. */
const TemplateLaneBody = z.object({
  key: z.string(),
  name: z.string(),
  position: z.number().optional(),
  isTerminal: z.boolean().default(false),
  gate: z.enum(['auto', 'human']).default('auto'),
  requirementGate: z.enum(['off', 'soft', 'hard']).default('soft'),
  requirements: z.array(LaneRequirementBody)
    .transform((requirements) => requirements.map((r, j) => ({ ...r, position: r.position ?? j }))),
});

const TemplateLanesBody = z.array(TemplateLaneBody)
  .transform((lanes) => lanes.map((lane, i) => ({ ...lane, position: lane.position ?? i })));

/** Every field `KanbanTemplateService.update` reads. */
const TemplateUpdateBody = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  teamType: z.string().optional(),
  priceCents: z.number().nullish(),
  pricingModel: z.string().nullish(),
  priceUnit: z.string().nullish(),
  lanes: TemplateLanesBody.optional(),
});

/** Every field `KanbanTemplateService.create` reads — it refuses a blank name itself. */
const TemplateCreateBody = TemplateUpdateBody.extend({
  name: z.string().default(''),
  slug: z.string().optional(),
  parentTemplateId: z.string().nullish(),
  forkFrom: z.string().optional(),
});

const TemplatePublicationBody = z.object({
  published: z.boolean(),
  visibility: TEMPLATE_VISIBILITY.optional(),
  priceCents: z.number().nullish(),
  pricingModel: z.string().nullish(),
  priceUnit: z.string().nullish(),
});

/** The handler refuses a missing template id itself. */
const ApplyTemplateBody = z.object({ templateId: z.string().nullish() });

/**
 * `SignoffContribution` — stored as JSON as sent, so unknown keys are KEPT
 * (`looseObject`); the known ones are checked by type.
 */
const SignoffContributionBody = z.looseObject({
  executionId: z.number().optional(),
  prdRevision: z.number().optional(),
  prUrl: z.string().optional(),
  diffFiles: z.array(z.string()).optional(),
  reviewThreadRef: z.string().optional(),
  toolRunId: z.string().optional(),
  autoAttested: z.boolean().optional(),
});

/**
 * A role sign-off. `verdict` and `memberKind` fall back (to `approved` / `human`)
 * when unrecognised, as they always did; the handler refuses a missing `roleKey`.
 */
const SignoffBody = z.object({
  roleKey: z.string().nullish(),
  laneKey: z.string().nullish(),
  verdict: z.string().nullish(),
  summary: z.string().nullish(),
  memberKind: z.string().nullish(),
  memberRef: z.string().nullish(),
  contribution: SignoffContributionBody.nullish(),
  waiveReason: z.string().nullish(),
});

/** Resource Assessment — the handler refuses a missing `roleKey` itself. */
const AddParticipantBody = z.object({
  roleKey: z.string().nullish(),
  responsibility: RESPONSIBILITY.optional(),
  stageKey: z.string().nullish(),
  note: z.string().nullish(),
});

/** `assignParticipant` refuses a blank role/assignee and an unknown kind with its own sentences. */
const AssignParticipantBody = z.object({
  roleKey: z.string().nullish(),
  assigneeRef: z.string().nullish(),
  assigneeKind: z.string().nullish(),
});

/** Create a child work-item task under a parent ticket — injected from the composition
 *  root (needs TaskService's key allocation). Absent ⇒ materialize endpoint 503s. */
export type CreateChildTaskPort = (args: {
  projectId: number; tenantId: number; title: string; parentTaskId: number;
  assignedAgentRef?: string | null; assignedUserId?: string | null;
}) => Promise<{ id: number }>;

const ROLE_LABEL = new Map(BUILTIN_ROLES.map((r) => [r.key, r.name]));
const roleLabel = (key: string): string => ROLE_LABEL.get(key) ?? key;

export function createKanbanRoutes(db: Db, createChild?: CreateChildTaskPort): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  const roleService = new JobRoleService(db);
  const templateService = new KanbanTemplateService(db);
  const assignmentService = new RoleAssignmentService(db);
  const rosterService = new RosterService(db, templateService, roleService, assignmentService);
  const auditService = new TicketAuditService(db);
  const participantsService = new TicketParticipantsService(db);

  const env = (c: { env: unknown }) => c.env as Env;

  /** The ticket's project, tenant-scoped — null when this workspace has no such task.
   *  Four handlers below needed the same two-line select to attribute an activity row
   *  or to resolve a parent; it lives here once. */
  const projectIdOf = async (tenantId: number, taskId: number): Promise<number | null> => {
    const [row] = await db.select({ projectId: tasks.projectId }).from(tasks)
      .where(scopedToTenant(tasks, tenantId, eq(tasks.id, taskId))).limit(1);
    return row?.projectId ?? null;
  };

  /** The per-ticket coordination gate, bound to this request: the verdict says whether
   *  the caller may coordinate `:taskId` and, when it may, under WHOSE authority. The
   *  refusal half already carries its own `{ error, remedy, projectId }` body. See
   *  application/kanban/coordinationGate.ts for why this is not `isManager`. */
  const coordinationVerdict = (c: Context<HonoEnv>) => coordinationGate(db, env(c), {
    tenantId: c.get('tenantId') as number,
    taskId: Number(c.req.param('taskId')),
    role: c.get('role') as TenantRole | null | undefined,
  });

  // ── Assignable workforce (the ONE cached union the picker fan-out replaces) ──
  // agents (incl. marketplace-hired) + human members + active hires, in one read.
  router.get('/assignable', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const key = assignableWorkforceCacheKey(tenantId);
    const data = await getOrSetCached(env(c), key, () => loadAssignableWorkforce(db, tenantId), {
      kvTtlSeconds: 60, l1TtlMs: 15_000,
    });
    return c.json(data);
  });

  // ── Assignee personalities (the cached map the hovercard reads) ─────────────
  // assignee-ref (`u:<userId>` / `c:<agentRef>`) → { name, psychometric }, for every
  // assignee that has a personality. One tenant-scoped read powers every board card,
  // task-drawer and standup hovercard — no per-hover fetch. Invalidated on any
  // personality write (auth PATCH /me, agent create/update).
  router.get('/assignee-profiles', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const data = await getOrSetCached(env(c), assigneeProfilesCacheKey(tenantId), () => loadAssigneeProfiles(db, tenantId), {
      kvTtlSeconds: 300, l1TtlMs: 30_000,
    });
    return c.json({ profiles: data });
  });

  // ── Roles ─────────────────────────────────────────────────────────────────
  router.get('/roles', async (c) => c.json({ roles: await roleService.list(env(c), c.get('tenantId') as number) }));

  router.post('/roles', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    // Bodies are read ABOVE the try throughout this router: its catch answers every
    // throw as a bare `{ error }`, which would flatten a shape refusal's field paths.
    const body = await parseBody(c, JobRoleBody);
    try {
      const role = await roleService.create(env(c), c.get('tenantId') as number, body);
      return c.json({ role }, 201);
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.patch('/roles/:key', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const body = await parseBody(c, JobRoleBody);
    try {
      await roleService.update(env(c), c.get('tenantId') as number, c.req.param('key'), body);
      return c.json({ ok: true });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.delete('/roles/:key', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    try {
      await roleService.remove(env(c), c.get('tenantId') as number, c.req.param('key'));
      return c.json({ ok: true });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  // ── Role assignments (pin an agent / human / hire to a role) ───────────────
  // Scope: no ?projectId → workspace-default rows (Workforce → Roles); ?projectId=N
  // → that project's roster (Recommended Roster card). Reads open; writes MANAGER.
  router.get('/role-assignments', async (c) => {
    const projectId = c.req.query('projectId');
    const scope = projectId != null && projectId !== '' ? Number(projectId) : null;
    return c.json({ assignments: await assignmentService.listForScope(env(c), c.get('tenantId') as number, scope) });
  });

  router.post('/role-assignments', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, RoleAssignmentBody);
    try {
      const assignment = await assignmentService.create(env(c), tenantId, (c.get('userId') as string) ?? null, body);
      await rosterService.invalidate(env(c), tenantId);
      return c.json({ assignment }, 201);
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.delete('/role-assignments/:id', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const tenantId = c.get('tenantId') as number;
    try {
      await assignmentService.remove(env(c), tenantId, c.req.param('id'));
      await rosterService.invalidate(env(c), tenantId);
      return c.json({ ok: true });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  // ── Templates ───────────────────────────────────────────────────────────────
  router.get('/templates', async (c) => c.json({ templates: await templateService.list(env(c), c.get('tenantId') as number) }));

  router.get('/templates/public', async (c) => c.json({ templates: await templateService.listPublic(env(c)) }));

  router.get('/templates/:id', async (c) => {
    const t = await templateService.getForViewer(env(c), c.get('tenantId') as number, c.req.param('id'), (c.get('userId') as string) ?? null);
    return t ? c.json(t) : c.json({ error: 'not found' }, 404);
  });

  router.post('/templates', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const body = await parseBody(c, TemplateCreateBody);
    try {
      const t = await templateService.create(env(c), c.get('tenantId') as number, (c.get('userId') as string) ?? null, body);
      return c.json({ template: t }, 201);
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.patch('/templates/:id', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const body = await parseBody(c, TemplateUpdateBody);
    try {
      const t = await templateService.update(env(c), c.get('tenantId') as number, c.req.param('id'), body);
      return c.json({ template: t });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.delete('/templates/:id', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    try {
      await templateService.remove(env(c), c.get('tenantId') as number, c.req.param('id'));
      return c.json({ ok: true });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.post('/templates/:id/publish', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const body = await parseBody(c, TemplatePublicationBody);
    try {
      await templateService.setPublication(env(c), c.get('tenantId') as number, c.req.param('id'), {
        ...body, publisherRef: (c.get('userId') as string) ?? null,
      });
      return c.json({ ok: true });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.post('/templates/:id/install', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    try {
      const t = await templateService.install(env(c), c.get('tenantId') as number, (c.get('userId') as string) ?? null, c.req.param('id'));
      return c.json({ template: t }, 201);
    } catch (e) {
      if (e instanceof TemplateLicenceRequiredError) return c.json(licenceRequiredBody(e), 402);
      return c.json({ error: (e as Error).message }, 400);
    }
  });

  // ── Apply a template to a project ────────────────────────────────────────────
  router.post('/projects/:projectId/apply', async (c) => {
    if (!isManager(c)) return c.json({ error: 'manager role required' }, 403);
    const tenantId = c.get('tenantId') as number;
    const projectId = Number(c.req.param('projectId'));
    const { templateId } = await parseBody(c, ApplyTemplateBody);
    if (!templateId) return c.json({ error: 'templateId is required' }, 400);
    const [project] = await db.select({ id: projects.id, name: projects.name }).from(projects).where(scopedToTenant(projects, tenantId, eq(projects.id, projectId))).limit(1);
    if (!project) return c.json({ error: 'project not found' }, 404);
    try {
      const result = await templateService.applyToProject(
        env(c), tenantId, projectId, templateId, project.name, (c.get('userId') as string) ?? null,
      );
      await rosterService.invalidate(env(c), tenantId, projectId);
      return c.json({ ok: true, ...result });
    } catch (e) {
      if (e instanceof TemplateLicenceRequiredError) return c.json(licenceRequiredBody(e), 402);
      return c.json({ error: (e as Error).message }, 400);
    }
  });

  router.get('/projects/:projectId/roster', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const projectId = Number(c.req.param('projectId'));
    return c.json({ roster: await rosterService.getRecommendedRoster(env(c), tenantId, projectId) });
  });

  router.get('/projects/:projectId/flagged', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const projectId = Number(c.req.param('projectId'));
    return c.json({ flagged: await auditService.listFlagged(env(c), tenantId, projectId) });
  });

  router.get('/flagged', async (c) =>
    c.json({ flagged: await auditService.listFlagged(env(c), c.get('tenantId') as number) }));

  // ── Per-ticket audit ─────────────────────────────────────────────────────────
  router.get('/tasks/:taskId/audit', async (c) => {
    const audit = await auditService.getAudit(env(c), c.get('tenantId') as number, Number(c.req.param('taskId')));
    return c.json({ audit });
  });

  // Recompute and sign-off WRITE the ticket's audit ledger, so they take the same
  // tier as the board's other working-team writes (lanes: requireRole(DEVELOPER)).
  // A viewer or a canvas contributor reads the audit; it does not move the ticket.
  router.post('/tasks/:taskId/audit/recompute', requireRole(TenantRole.DEVELOPER), async (c) => {
    try {
      const audit = await auditService.computeAudit(env(c), c.get('tenantId') as number, Number(c.req.param('taskId')));
      return c.json({ audit });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.post('/tasks/:taskId/signoff', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const taskId = Number(c.req.param('taskId'));
    const body = await parseBody(c, SignoffBody);
    if (!body.roleKey) return c.json({ error: 'roleKey is required' }, 400);
    const verdict: SignoffVerdict = ['approved', 'changes_requested', 'waived', 'delegated'].includes(body.verdict as string) ? (body.verdict as SignoffVerdict) : 'approved';
    if ((verdict === 'waived' || verdict === 'delegated') && !body.waiveReason?.trim() && !body.summary?.trim()) {
      return c.json({ error: 'a reason is required to waive or delegate a required role' }, 400);
    }
    try {
      // The signer identity defaults to the authed human, but an AGENT acting as a role
      // reviewer (via the kanban.signoff MCP tool) supplies its own kind/ref so the
      // ledger attributes the sign-off to the agent, not a phantom human.
      const memberKind = body.memberKind === 'agent' || body.memberKind === 'human' ? body.memberKind : 'human';
      const userId = (c.get('userId') as string) || null;
      const memberRef = body.memberRef?.trim() || userId;
      const taskProjectId = await projectIdOf(tenantId, taskId);
      if (taskProjectId == null) return c.json({ error: 'task not found' }, 404);

      // RBAC (default-deny, AC-6): only a member ROLE-CAPABLE of roleKey may sign off as
      // it. Agents check capability; humans pass if manager, pinned, or discipline-matched.
      const capable = memberKind === 'agent'
        ? await isAgentRefRoleCapable(db, tenantId, memberRef, body.roleKey, taskProjectId)
        : (isManager(c) || await humanIsRoleCapable(db, tenantId, memberRef, body.roleKey, taskProjectId));
      if (!capable) return c.json({ error: `not authorized to sign off as role '${body.roleKey}'` }, 403);

      const memberName = await resolveMemberDisplayName(db, tenantId, memberKind, memberRef);
      const audit = await auditService.recordSignoff(env(c), tenantId, {
        taskId,
        roleKey: body.roleKey,
        laneKey: body.laneKey,
        verdict,
        summary: body.summary,
        memberKind,
        memberRef,
        memberName,
        contribution: body.contribution ?? null,
        waiveReason: body.waiveReason ?? null,
      });
      // Keep the participation manifest in step with the ledger.
      await participantsService.syncStates(env(c), tenantId, taskId);
      await participantsService.invalidate(env(c), taskId);
      // A reviewer's changes_requested reopens the stage's producer slot(s); the
      // coordinator call below dispatches the rework run.
      await onReviewerVerdict(env(c), db, {
        tenantId, taskId, roleKey: body.roleKey, laneKey: body.laneKey, verdict, summary: body.summary,
        actor: { kind: memberKind, ref: memberRef ?? null, name: memberName ?? memberRef ?? 'reviewer' },
      });
      // Sign-off may be the final missing requirement for this stage. Hand control
      // back to the ticket's Coordinator, which alone verifies + advances managed
      // tickets and dispatches the next role.
      await coordinateTicket(env(c), db, buildRuntimeService(env(c), db), { tenantId, taskId }).catch(() => null);

      // Emit the accountability trail on the HTTP path too (previously MCP-only).
      const actor = memberKind === 'agent'
        ? cloudAgentActor(memberRef ?? 'agent', memberName ?? memberRef ?? 'agent')
        : await resolveHumanActor(env(c), db, tenantId, memberRef ?? userId ?? '');
      await recordActivity(env(c), db, {
        tenantId, projectId: taskProjectId, actor,
        verb: verdict === 'approved' || verdict === 'waived' ? 'ticket.role.completed' : 'ticket.signed_off',
        targetType: 'task', targetId: String(taskId), targetLabel: `#${taskId}`,
        summary: `${roleLabel(body.roleKey)} ${verdict.replace('_', ' ')}${body.summary ? `: ${body.summary}` : ''}`.slice(0, 300),
        metadata: { roleKey: body.roleKey, verdict, laneKey: body.laneKey ?? null },
      });
      return c.json({ audit });
    } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  });

  router.post('/tasks/:taskId/handoff', async (c) => {
    const taskId = Number(c.req.param('taskId'));
    if (!Number.isSafeInteger(taskId) || taskId <= 0) return c.json({ error: 'invalid task id' }, 400);
    const admission = await coordinationVerdict(c);
    if (!admission.ok) return c.json({ error: admission.error, remedy: admission.remedy }, admission.status);
    const tenantId = c.get('tenantId') as number;
    const segmentId = c.get('segmentId');
    const body = await parseBody(c, HandoffBody);
    const identity = requestActor(c);
    const actor = identity.actorAgentRef
      ? cloudAgentActor(identity.actorAgentRef, identity.actorAgentRef)
      : identity.actorAgentHostId != null
        ? hostAgentActor(identity.actorAgentHostId, String(identity.actorAgentHostId))
        : await resolveHumanActor(env(c), db, tenantId, identity.actorUserId ?? '');
    const result = await recordExplicitTicketHandoff(env(c), db, { ...body, tenantId, taskId, actor, ...(segmentId ? { segmentId } : {}) });
    return result.ok ? c.json(result, 201) : c.json({ error: result.error }, result.status);
  });

  // ── Participation manifest & Accountability Report ───────────────────────────
  // The manifest (who MUST participate, who has, with what evidence) — cached.
  router.get('/tasks/:taskId/participants', async (c) =>
    c.json({ participants: await participantsService.listParticipants(env(c), c.get('tenantId') as number, Number(c.req.param('taskId'))) }));

  // The Accountability Report — Who / When / Verdict / Comments / Contribution + gaps.
  router.get('/tasks/:taskId/accountability', async (c) =>
    c.json({ accountability: await participantsService.getAccountability(env(c), c.get('tenantId') as number, Number(c.req.param('taskId'))) }));

  // Per-project participation progress for the board's %-complete chips (cached).
  router.get('/projects/:projectId/participants-summary', async (c) =>
    c.json({ summary: await participantsService.projectSummary(env(c), c.get('tenantId') as number, Number(c.req.param('projectId'))) }));

  // Force a Coordinator tick — derive the manifest + dispatch the next required role.
  router.post('/tasks/:taskId/coordinate', async (c) => {
    const verdict = await coordinationVerdict(c);
    if (!verdict.ok) return c.json({ error: verdict.error, remedy: verdict.remedy, projectId: verdict.projectId }, 403);
    const result = await coordinateTicket(env(c), db, buildRuntimeService(env(c), db), {
      tenantId: c.get('tenantId') as number, taskId: Number(c.req.param('taskId')),
      // An explicit human click IS the approval — the role asks override the failure
      // breaker the same way "Run now" does, so the button works on a halted ticket.
      force: true,
    });
    // The authority travels WITH the result: loosening the gate has to RECORD who was
    // admitted, not erase the difference between a manager's decision and an open board's.
    return c.json({ result, authority: verdict.authority });
  });

  // Resource Assessment — add a role the ticket needs beyond the template (designer,
  // security engineer, …). Coordination-gated. An unstaffed add surfaces as a resource gap.
  router.post('/tasks/:taskId/participants', async (c) => {
    const verdict = await coordinationVerdict(c);
    if (!verdict.ok) return c.json({ error: verdict.error, remedy: verdict.remedy, projectId: verdict.projectId }, 403);
    const tenantId = c.get('tenantId') as number;
    const taskId = Number(c.req.param('taskId'));
    const body = await parseBody(c, AddParticipantBody);
    if (!body.roleKey) return c.json({ error: 'roleKey is required' }, 400);
    const participant = await participantsService.addParticipant(env(c), tenantId, taskId, {
      roleKey: body.roleKey, responsibility: body.responsibility, stageKey: body.stageKey, note: body.note,
    });
    if (participant) {
      await recordActivity(env(c), db, {
        tenantId, projectId: await projectIdOf(tenantId, taskId), actor: await resolveHumanActor(env(c), db, tenantId, (c.get('userId') as string) ?? ''),
        verb: 'ticket.resource.assessed', targetType: 'task', targetId: String(taskId), targetLabel: `#${taskId}`,
        summary: `Added required role ${roleLabel(body.roleKey)}${participant.state === 'unstaffed' ? ' (resource gap — unstaffed)' : ''}`.slice(0, 300),
        // WHO was admitted, on the row the board's history reads.
        metadata: { roleKey: body.roleKey, state: participant.state, authority: verdict.authority },
      });
    }
    return c.json({ participant });
  });

  // Staff an existing manifest role. This is deliberately distinct from Resource
  // Assessment above: assignment never invents another participant row.
  router.patch('/tasks/:taskId/participants/assign', async (c) => {
    const verdict = await coordinationVerdict(c);
    if (!verdict.ok) return c.json({ error: verdict.error, remedy: verdict.remedy, projectId: verdict.projectId }, 403);
    const tenantId = c.get('tenantId') as number;
    const taskId = Number(c.req.param('taskId'));
    const body = await parseBody(c, AssignParticipantBody);
    try {
      const result = await participantsService.assignParticipant(env(c), tenantId, taskId, {
        roleKey: body.roleKey ?? '',
        assigneeRef: body.assigneeRef ?? '',
        assigneeKind: body.assigneeKind as 'agent' | 'user',
      });
      await recordActivity(env(c), db, {
        tenantId, projectId: await projectIdOf(tenantId, taskId),
        actor: await resolveHumanActor(env(c), db, tenantId, (c.get('userId') as string) ?? ''),
        verb: 'ticket.participant.assigned', targetType: 'task', targetId: String(taskId), targetLabel: `#${taskId}`,
        summary: `Assigned ${body.assigneeKind} ${body.assigneeRef} to role ${roleLabel(body.roleKey ?? '')}`.slice(0, 300),
        metadata: {
          roleKey: body.roleKey, assigneeRef: body.assigneeRef, assigneeKind: body.assigneeKind, updated: result.updated,
          // WHO was admitted, on the row the board's history reads.
          authority: verdict.authority,
        },
      });
      return c.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = /not found|not a tenant member/.test(message) ? 404 : 400;
      return c.json({ error: message }, status);
    }
  });

  router.delete('/tasks/:taskId/participants/:participantId', async (c) => {
    const verdict = await coordinationVerdict(c);
    if (!verdict.ok) return c.json({ error: verdict.error, remedy: verdict.remedy, projectId: verdict.projectId }, 403);
    try {
      await participantsService.removeParticipant(env(c), c.get('tenantId') as number, Number(c.req.param('taskId')), c.req.param('participantId'));
      return c.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return c.json({ error: message }, /not found/.test(message) ? 404 : 409);
    }
  });

  // Materialize a child work-item task per resolved participant (the %-complete rollup).
  //
  // THE RESPONSE MUST NOT WAIT ON A MODEL. Each participant's child is created by
  // TaskService, which on an agent-assigned task runs the Epic assessment — the LLM
  // free-model cascade in production. Awaiting that per participant meant one click
  // on THIS endpoint put a full cascade per participant in front of the reply
  // (measured: 1,158 error events, slowest call 5m 6s). So the child ROWS and the
  // `created` count still happen inline — they are cheap writes and `created` is what
  // the %-complete rollup is built on — while the assessment fan-out is handed to
  // `waitUntil`, exactly as the ordinary task routes fire their post-response work.
  // `waitUntil` KEEPS the promise alive past the response; awaiting nothing here is
  // what bounds the request.
  router.post('/tasks/:taskId/participants/materialize', async (c) => {
    const verdict = await coordinationVerdict(c);
    if (!verdict.ok) return c.json({ error: verdict.error, remedy: verdict.remedy, projectId: verdict.projectId }, 403);
    if (!createChild) return c.json({ error: 'child-task creation unavailable' }, 503);
    const tenantId = c.get('tenantId') as number;
    const taskId = Number(c.req.param('taskId'));
    const projectId = await projectIdOf(tenantId, taskId);
    if (projectId == null) return c.json({ error: 'task not found' }, 404);
    const result = await runInRequestScope(bulkCreateScope((task) => c.executionCtx.waitUntil(task)), () =>
      participantsService.materializeWorkItems(env(c), tenantId, taskId, (input) =>
        createChild({ projectId, tenantId, title: input.title, parentTaskId: input.parentTaskId, assignedAgentRef: input.assignedAgentRef, assignedUserId: input.assignedUserId })));
    // A fan-out child never fans out again: say why nothing was created rather than a bare 0.
    if (result.skipped === 'fanout_child') {
      return c.json({
        created: 0,
        skipped: result.skipped,
        reason: `Ticket #${taskId} is itself a fan-out work item of another ticket; materialize on the parent ticket instead.`,
      });
    }
    return c.json({ created: result.created });
  });

  return router;
}
