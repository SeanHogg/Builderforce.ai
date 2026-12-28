import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
/**
 * Manager routes — /api/manager
 *
 * The human-facing surface for the AI Manager. A human manager sees + drives the
 * SAME concepts the AI manager acts on: the effective policy + designation, the
 * priority-ranked backlog, the coordination stats, the decision activity feed, and
 * a "run the manager now" button. Every read is tenant-scoped to the project.
 *
 *   GET   /api/manager/defaults             workspace-wide autonomy defaults + resolved policy
 *   PATCH /api/manager/defaults             set the workspace defaults (MANAGER)
 *   GET   /api/manager/:projectId           config + policy + stats + ranked backlog
 *   PUT   /api/manager/:projectId           designate a manager + tune policy (MANAGER)
 *   POST  /api/manager/:projectId/run       run the manager pass now (MANAGER)
 *   GET   /api/manager/:projectId/activity  the decision audit feed
 *   GET   /api/manager/:projectId/stalls    the stuck-ticket register (0367)
 *   GET   /api/manager/:projectId/digest    what you + the team accomplished today
 *   GET   /api/manager/:projectId/chat      the manager's accountability chat + who answers
 *   POST  /api/manager/:projectId/blocked-prs/close  bulk-close retired PRs whose ticket is done (MANAGER)
 */
import { Hono } from 'hono';
import { and, eq, sql, asc, desc, inArray } from 'drizzle-orm';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole, TaskStatus, NON_TERMINAL_TASK_STATUSES } from '../../domain/shared/types';
import { managerRuns, projects, tasks, pullRequests } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { computeDecompositionCensus } from '../../application/manager/decompositionCensus';
import type { HonoEnv, Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { RuntimeService } from '../../application/runtime/RuntimeService';
import {
  getManagerConfigRow, getEffectiveManagerPolicy, upsertManagerConfig,
  listManagerActions, runManagerForProject, createManagerRunTask, finalizeManagerRunTask,
  recordManagerAction, createManagerCoachingTask, syncManagerRosterRole,
  getTenantManagerDefaults, upsertTenantManagerDefaults, type TenantManagerDefaultsPatch,
} from '../../application/manager/ManagerService';
import { latestStateDecision } from '../../application/manager/managerActionJournal';
import { getStallRegister } from '../../application/manager/stallWatch';
import { getStallCensus, invalidateStallCensus } from '../../application/manager/stallCensus';
import { getDailyDigest } from '../../application/manager/dailyDigest';
import { resolveManagerVoice } from '../../application/manager/managerChat';
import type { BrainService } from '../../application/brain/BrainService';
import { listSystemicFindings } from '../../application/manager/systemicDiagnosis';
import { closeRetiredPullRequests, MAX_BULK_CLOSE } from '../../application/manager/closeRetiredPullRequests';
import {
  normalizePrMergePolicy, resolveTenantManagerDefaults, DEFAULT_MANAGER_POLICY, isProjectManaged,
  AGENT_REASSIGN_IDLE_HOURS_RANGE, AGENT_REASSIGN_MAX_PER_SESSION_RANGE,
} from '../../application/manager/managerPolicy';
import { resolveManagerTypesForTenant, normalizeManagerType } from '../../application/manager/managerTypes';
import { shipPoliciesOf } from '../../application/manager/shipPolicyOf';
import { SHIP_MODES, type ShipMode } from '@builderforce/agent-tools/run-guards';
import {
  addManagerDirective, listManagerDirectives, setManagerDirectiveStatus,
  type ManagerDirectiveStatus,
} from '../../application/manager/managerDirectives';
import { notSystemTask, SYSTEM_TASK_SOURCE_MANAGER } from '../../application/task/taskScope';
import { getTenantTokenAvailability } from '../../application/llm/tenantTokenAvailability';
import { recordActivity, resolveActorFromContext } from '../../application/activity/activityLog';
import { loadProjectInTenant } from '../../application/project/projectOwnership';
import { limitParam } from './queryParams';
import { parseBody, z } from './requestBody';
import { composeDispatcherLabel } from '../../application/runtime/dispatcherLabel';
import { publishProjectStaffingChanged } from '../../application/swimlane/boardChangePublisher';

// ── Request bodies ───────────────────────────────────────────────────────────
// Tri-state fields (0363/0365/0386): true/false = an explicit decision, null =
// inherit the tier above, absent = leave whatever is stored alone.
const zTriBool = z.boolean().nullable().optional();
const zTriNumber = z.number().nullable().optional();
// PRD 48 ship mode (1356): one of the four modes, null = inherit, absent = leave alone.
// An unknown string is REJECTED (400), never coerced — a typo must not pick a mode.
const zTriShipMode = z.enum(SHIP_MODES as [ShipMode, ...ShipMode[]]).nullable().optional();

const DefaultsBody = z.object({
  enabled: zTriBool,
  prMergePolicy: z.string().nullable().optional(),
  autoAssign: zTriBool,
  autoBusinessValue: zTriBool,
  autoPrioritize: zTriBool,
  autoSchedule: zTriBool,
  requireSignoffToComplete: zTriBool,
  allowAutoMerge: zTriBool,
  allowUnattendedCeremonies: zTriBool,
  allowAgentReassignment: zTriBool,
  agentReassignIdleHours: zTriNumber,
  agentReassignMaxPerSession: zTriNumber,
  allowAutoStaffLanes: zTriBool,
  // Workspace-only (1153): deliberately absent from ConfigBody — no project may set it.
  managerMayCloseReviewedTickets: zTriBool,
  shipMode: zTriShipMode,
});

const ConfigBody = z.object({
  managerRef: z.string().nullable().optional(),
  enabled: z.boolean().optional(),
  prMergePolicy: z.string().optional(),
  autoAssign: z.boolean().optional(),
  autoBusinessValue: z.boolean().optional(),
  autoPrioritize: z.boolean().optional(),
  autoSchedule: z.boolean().optional(),
  managerType: z.string().optional(),
  requireSignoffToComplete: z.boolean().optional(),
  allowAutoMerge: zTriBool,
  allowUnattendedCeremonies: zTriBool,
  allowAgentReassignment: zTriBool,
  agentReassignIdleHours: zTriNumber,
  agentReassignMaxPerSession: zTriNumber,
  allowAutoStaffLanes: zTriBool,
  // NOT tri-state (1177): the column is NOT NULL and there is no workspace tier to
  // inherit from, so a project either requires the manager role for coordination or it
  // does not — exactly like `requireSignoffToComplete` above.
  coordinationRequiresManager: z.boolean().optional(),
  // PRD 23 canary mode (1312) — NOT NULL, project-only, so a plain boolean.
  canary: z.boolean().optional(),
  // PRD 48 (1356) — tri-state: null = inherit the workspace default.
  shipMode: zTriShipMode,
});

const ClosePrsBody = z.object({
  prIds: z.array(z.string()).min(1, 'prIds must be a non-empty array of pull-request ids'),
});

const CoachBody = z.object({
  directive: z.string().optional(),
  scope: z.enum(['project', 'tenant']).optional(),
  mode: z.enum(['directive', 'task']).optional(),
  expiresInDays: z.number().optional(),
});

const DirectiveStatusBody = z.object({ status: z.string().optional() });

/**
 * The `reason` a `merge_blocked` decision recorded, out of its raw `detail` TEXT.
 *
 * `manager_actions.detail` is a `text` column holding JSON, so this cannot be done in
 * SQL: `detail->>'reason'` is a hard error (`operator does not exist: text ->> unknown`)
 * and `detail::jsonb` throws on the first row whose text is not valid JSON. Parsing here
 * makes a malformed row cost exactly that row's reason instead of the whole query — which
 * is what happened when the SQL version's failure was swallowed and the surface printed
 * "49 waiting on a person" above an empty list.
 *
 * A detail that is absent, malformed, or carries no `reason` simply has none to show; the
 * PR is still listed, because being on this list at all is the actionable fact.
 */
function parseBlockedReason(detailRaw: string | null): string | null {
  if (!detailRaw) return null;
  try {
    const parsed = JSON.parse(detailRaw) as { reason?: unknown };
    return typeof parsed?.reason === 'string' ? parsed.reason : null;
  } catch {
    return null;
  }
}

export function createManagerRoutes(
  db: Db,
  runtimeService: RuntimeService,
  brainService: BrainService,
): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  /** Verify the project belongs to the caller's tenant; returns it or null. */
  async function ownProject(tenantId: number, projectId: number) {
    const p = await loadProjectInTenant(db, tenantId, projectId, { id: projects.id });
    return p ?? null;
  }

  // ── workspace (tenant) autonomy defaults (migration 0363) ─────────────────
  //
  // Registered BEFORE '/:projectId' so the literal segment is never swallowed by the
  // param route. The three-tier fold means these two endpoints and the per-project ones
  // describe the SAME policy at different scopes, resolved by the one shared function.

  /**
   * A TRI-STATE body field. `undefined` = "the caller didn't mention it, leave it alone";
   * `null` = "clear this workspace opinion, fall back to the hardcoded default"; a
   * boolean = an explicit workspace opinion. Anything else is ignored rather than
   * coerced, so a malformed field can never silently widen or narrow authority.
   */
  function triStateBool(v: unknown): boolean | null | undefined {
    if (v === undefined) return undefined;
    if (v === null) return null;
    return typeof v === 'boolean' ? v : undefined;
  }

  /**
   * A TRI-STATE numeric body field (0365). Same three-way contract as
   * {@link triStateBool}, plus a range clamp — an out-of-range or non-numeric value is
   * IGNORED rather than clamped, because silently rewriting "reassign after 0 hours" to
   * the minimum would grant more autonomy than the operator typed.
   */
  function triStateNumber(v: unknown, range: { min: number; max: number }): number | null | undefined {
    if (v === undefined) return undefined;
    if (v === null) return null;
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    const n = Math.round(v);
    return n >= range.min && n <= range.max ? n : undefined;
  }

  /**
   * The workspace posture, in three parts, all resolved SERVER-SIDE by the one shared fold:
   *   • `defaults`      — the raw stored opinions (nulls included, so the UI can tell
   *                       "not set" from "set to the same value as the default").
   *   • `policy`        — what a project with no config row of its own gets.
   *   • `builtinPolicy` — the tier BELOW this one, i.e. what a field left unset resolves
   *                       to. Sent explicitly so the "Use default → currently X" hint is
   *                       never computed on the client; folding tiers in two places is how
   *                       a surface ends up promising something the manager won't do.
   */
  const defaultsPayload = (defaults: Awaited<ReturnType<typeof getTenantManagerDefaults>>) => ({
    defaults,
    policy: resolveTenantManagerDefaults(defaults),
    builtinPolicy: DEFAULT_MANAGER_POLICY,
  });

  // GET /api/manager/defaults — read-through cached inside getTenantManagerDefaults and
  // invalidated by the PATCH below.
  router.get('/defaults', async (c) => {
    const tenantId = c.get('tenantId');
    return c.json(defaultsPayload(await getTenantManagerDefaults(db, tenantId, c.env as Env)));
  });

  // PATCH /api/manager/defaults — set the workspace defaults (managers only). Same role
  // gate as the per-project PUT: whoever may grant a project merge authority may grant it
  // workspace-wide.
  router.patch('/defaults', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId');
    const userId = (c as { get(k: 'userId'): string | undefined }).get('userId');
    const body = await parseBody(c, DefaultsBody);

    const patch: TenantManagerDefaultsPatch = {};
    const bools = [
      'enabled', 'autoAssign', 'autoBusinessValue', 'autoPrioritize', 'autoSchedule',
      'requireSignoffToComplete', 'allowAutoMerge',
      'allowUnattendedCeremonies', 'allowAgentReassignment', 'allowAutoStaffLanes',
      // Review-and-close authority (1153) — an account-admin decision; this route's
      // requireRole(MANAGER) is what makes it one.
      'managerMayCloseReviewedTickets',
    ] as const;
    for (const key of bools) {
      const v = triStateBool(body[key]);
      if (v !== undefined) patch[key] = v;
    }
    const idle = triStateNumber(body.agentReassignIdleHours, AGENT_REASSIGN_IDLE_HOURS_RANGE);
    if (idle !== undefined) patch.agentReassignIdleHours = idle;
    const cap = triStateNumber(body.agentReassignMaxPerSession, AGENT_REASSIGN_MAX_PER_SESSION_RANGE);
    if (cap !== undefined) patch.agentReassignMaxPerSession = cap;
    if (body.prMergePolicy !== undefined) {
      patch.prMergePolicy = body.prMergePolicy === null || body.prMergePolicy === ''
        ? null
        : normalizePrMergePolicy(body.prMergePolicy);
    }
    if (body.shipMode !== undefined) patch.shipMode = body.shipMode;

    const defaults = await upsertTenantManagerDefaults(db, tenantId, patch, {
      updatedBy: userId ?? null,
      env: c.env as Env,
    });
    const payload = defaultsPayload(defaults);

    // Autonomy posture is a governance change — record WHO changed it on the shared
    // audit timeline, not just in the row's updated_by.
    await recordActivity(c.env as Env, db, {
      tenantId,
      actor: await resolveActorFromContext(c.env as Env, db, c),
      verb: 'manager.defaults.update',
      targetType: 'tenant', targetId: tenantId,
      summary: `Updated the workspace AI Manager defaults (merge authority: ${payload.policy.allowAutoMerge ? 'granted' : 'withheld'}; review-and-close: ${payload.policy.managerMayCloseReviewedTickets ? 'granted' : 'withheld'}; ship mode: ${payload.policy.shipMode}${payload.policy.shipModeSource === 'default' ? ' (built-in default)' : ''}).`,
      metadata: { patch },
    }).catch((error) => { /* the timeline is best-effort — never fail the write */ 
      reportCaughtError(error, { source: "presentation/routes/managerRoutes.ts", operation: "createManagerRoutes" });
    });

    return c.json(payload);
  });

  // GET /api/manager/:projectId — config + effective policy + coordination stats +
  // the priority-ranked backlog the manager produced. Not cached (live state).
  router.get('/:projectId', async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }

    // `policy` is the full three-tier fold; `tenantPolicy` (below) is the tier this
    // project INHERITS — both resolved by the shared fold, so the project form can label a
    // control "inherited from the workspace: X" WITHOUT re-implementing precedence.
    const [config, policy, tenantDefaults] = await Promise.all([
      getManagerConfigRow(db, tenantId, projectId),
      getEffectiveManagerPolicy(db, tenantId, projectId, c.env as Env),
      getTenantManagerDefaults(db, tenantId, c.env as Env),
    ]);

    // Coordination stats (small aggregate queries).
    const [counts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        unscored: sql<number>`count(*) filter (where ${tasks.businessValue} is null)::int`,
        unranked: sql<number>`count(*) filter (where ${tasks.managerRank} is null)::int`,
        // Work with NO place on the timeline (0364) — the number that made the planning
        // spine read "no dates" from top to bottom, now visible before a human notices it.
        undated: sql<number>`count(*) filter (where ${tasks.startDate} is null and ${tasks.dueDate} is null)::int`,
        unowned: sql<number>`count(*) filter (where ${tasks.assignedUserId} is null and ${tasks.assignedAgentRef} is null and ${tasks.assignedAgentHostId} is null)::int`,
        // Role/diagnostic coverage, read off the denormalised verdict on the task —
        // free here (same aggregate) rather than a second pass over ticket_audits.
        flagged: sql<number>`count(*) filter (where ${tasks.auditStatus} = 'flagged')::int`,
      })
      .from(tasks)
      .where(scopedToTenant(tasks, tenantId, eq(tasks.projectId, projectId), eq(tasks.archived, false), inArray(tasks.status, NON_TERMINAL_TASK_STATUSES), notSystemTask));

    // Which planner produced this project's Epics — an application-layer aggregate,
    // so the surface renders a number instead of inferring one from a loaded list.
    const decomposition = await computeDecompositionCensus(db, tenantId, projectId);

    const [prCount] = await db
      .select({ open: sql<number>`count(*)::int` })
      .from(pullRequests)
      .where(and(eq(pullRequests.tenantId, tenantId), eq(pullRequests.projectId, projectId), eq(pullRequests.status, 'open')));

    // ── PULL REQUESTS THE MANAGER HAS RETIRED TO A HUMAN ────────────────────────────
    //
    // Structural sync/provider ceilings retire a PR to a human. Content conflicts do
    // not: the single-head merge train now backs off and retries those autonomously.
    // Historical conflict_exhausted rows therefore must not keep appearing in this pile.
    // `merge_blocked` is an entry in a decision FEED,
    // ordered by time, with no way to tell the one PR worth opening from 300 that are
    // not. A queue nobody can rank is only marginally better than a livelock.
    //
    // So: rank it the way the board ranks everything else — by the business value of the
    // ticket the PR would deliver. One indexed anti-join over the manager's own actions
    // (idx_manager_actions_pr_scope, 0383) plus a left join for the ticket, bounded.
    const blockedPrs = await db
      .select({
        id: pullRequests.id,
        number: pullRequests.number,
        url: pullRequests.url,
        taskId: pullRequests.taskId,
        taskKey: tasks.key,
        title: tasks.title,
        businessValue: tasks.businessValue,
        // A ticket already finished by another route is the bulk-close candidate: its PR
        // is open, blocked, and no longer needed. Surfaced so the pile can be triaged in
        // two groups rather than read one row at a time.
        taskStatus: tasks.status,
        // The raw `detail` TEXT, parsed below — not `detail->>'reason'`.
        // `manager_actions.detail` is a `text` column holding JSON, so the JSON operator
        // is a hard SQL error (`operator does not exist: text ->> unknown`) which the
        // trailing `.catch(() => [])` then swallowed whole: the first capture after this
        // shipped read "Pull requests waiting on a PERSON (49)" followed by "the endpoint
        // returns the top 0 by value" — a count from one query and an empty list from
        // another, with the failure invisible. Casting is not the fix either: `::jsonb`
        // throws on any row whose detail is not valid JSON, which is the same outage one
        // bad row away.
        detailRaw: sql<string | null>`(
          select a.detail from manager_actions a
          where a.pr_id = ${pullRequests.id} and a.action_type = 'merge_blocked'
            and coalesce(a.detail, '') not like '%"reason":"conflict_exhausted"%'
          order by a.created_at desc limit 1
        )`,
        blockedAt: sql<string | null>`(
          select max(a.created_at) from manager_actions a
          where a.pr_id = ${pullRequests.id} and a.action_type = 'merge_blocked'
            and coalesce(a.detail, '') not like '%"reason":"conflict_exhausted"%'
        )`,
      })
      .from(pullRequests)
      .leftJoin(tasks, eq(tasks.id, pullRequests.taskId))
      .where(and(
        eq(pullRequests.tenantId, tenantId),
        eq(pullRequests.projectId, projectId),
        eq(pullRequests.status, 'open'),
        sql`exists (
          select 1 from manager_actions a
          where a.tenant_id = ${tenantId} and a.project_id = ${projectId}
            and a.pr_id = ${pullRequests.id} and a.action_type = 'merge_blocked'
            and coalesce(a.detail, '') not like '%"reason":"conflict_exhausted"%'
        )`,
      ))
      // Highest-value ticket first — the whole point. NULLS LAST so an unscored ticket
      // does not outrank a scored one purely by being unknown.
      .orderBy(sql`${tasks.businessValue} desc nulls last`, desc(pullRequests.updatedAt))
      .limit(50)
      // Reported, not swallowed. A `.catch(() => [])` here is what made a broken query
      // look like an empty pile beside a count of 49.
      .catch((error) => {
        reportCaughtError(error, { source: 'presentation/routes/managerRoutes.ts', operation: 'blockedPrs' });
        return [];
      });
    const [blockedPrCount] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(pullRequests)
      .where(and(
        eq(pullRequests.tenantId, tenantId),
        eq(pullRequests.projectId, projectId),
        eq(pullRequests.status, 'open'),
        sql`exists (
          select 1 from manager_actions a
          where a.tenant_id = ${tenantId} and a.project_id = ${projectId}
            and a.pr_id = ${pullRequests.id} and a.action_type = 'merge_blocked'
            and coalesce(a.detail, '') not like '%"reason":"conflict_exhausted"%'
        )`,
      ))
      .catch(() => [{ n: 0 }]);

    // The ranked backlog (what the team should work next, in order).
    const backlog = await db
      .select({
        id: tasks.id, key: tasks.key, title: tasks.title, status: tasks.status, priority: tasks.priority,
        businessValue: tasks.businessValue, businessValueRationale: tasks.businessValueRationale,
        managerRank: tasks.managerRank, dueDate: tasks.dueDate,
        assignedUserId: tasks.assignedUserId, assignedAgentRef: tasks.assignedAgentRef, assignedAgentHostId: tasks.assignedAgentHostId,
      })
      .from(tasks)
      .where(scopedToTenant(tasks, tenantId, eq(tasks.projectId, projectId), eq(tasks.archived, false), inArray(tasks.status, NON_TERMINAL_TASK_STATUSES), notSystemTask))
      .orderBy(sql`${tasks.managerRank} asc nulls last`, asc(tasks.updatedAt))
      .limit(30);

    const actions = await listManagerActions(db, tenantId, projectId, 30);

    // ── THE STANDING VERDICTS, WHATEVER THEIR AGE ───────────────────────────────────
    // Two of the manager's decisions are STATES, not events, and are therefore journalled
    // only when they change: the board-staffing sweep's verdict and the triage stage's
    // ceiling picture. The moment that landed (api 2026.7.198) every reader that scanned
    // the 30-row feed for them went blind — the diagnostics report printed "no
    // board-staffing decision in the last 30 — the sweep found nothing to staff" beside a
    // 306-ticket cohort of stages that authorise no role, which is the precise
    // contradiction that block exists to catch. Asked for by name, they are always
    // present, and their `createdAt` is what tells a reader how old the answer is.
    const [boardStaffing, triageLimits] = await Promise.all([
      latestStateDecision(db, { tenantId, projectId, actionType: 'assign' }).catch(() => null),
      latestStateDecision(db, { tenantId, projectId, actionType: 'triage' }).catch(() => null),
    ]);

    // Autonomy health: the cron manager sweep + the autonomous executor BOTH gate on
    // the tenant's token budget and silently skip a tenant that's out of it — so a
    // capped tenant sees its board freeze (no ranking, no assignment, no dispatch, no
    // Evermind learning) with no on-surface reason, and only manual "Run manager now"
    // (which does NOT token-gate) still works. Surface the gate verdict so a stale
    // "last managed" reads as "autonomy paused — out of tokens", not a silent break.
    // Fail OPEN (treat an unknown as "has budget") — same contract as the sweep.
    const tokenAvailability = await getTenantTokenAvailability(db, tenantId, undefined, c.env as Env).catch(() => null);
    const autonomy = {
      tokenBlocked: tokenAvailability ? !tokenAvailability.hasTokens : false,
      reason: tokenAvailability?.reason ?? null,
      effectivePlan: tokenAvailability?.effectivePlan ?? null,
    };

    // The manager-type catalog: built-in domains PLUS one type per tenant CUSTOM job
    // role (id `role:<key>`) — so a manager's type and its roster role are one concept.
    // Built-ins carry their roster roleKey; the UI localizes their label/description by
    // id, and renders custom types by the (already tenant-authored) label/description.
    const managerTypes = (await resolveManagerTypesForTenant(c.env as Env, db, tenantId).catch(() => []))
      .map((mt) => ({ id: mt.id, roleKey: mt.roleKey, builtin: mt.builtin, label: mt.label, description: mt.description }));
    const directives = await listManagerDirectives(db, tenantId, projectId, 50).catch(() => []);

    // The manager's OWN run tasks (source = 'manager') — every "Backlog management
    // pass" the manager kicked off, surfaced with its owner + status so a human can
    // see the manager's open / in-progress / done work, not just its decisions.
    const runTasks = await db
      .select({
        id: tasks.id, key: tasks.key, title: tasks.title, status: tasks.status, summary: tasks.description,
        assignedUserId: tasks.assignedUserId, assignedAgentRef: tasks.assignedAgentRef, assignedAgentHostId: tasks.assignedAgentHostId,
        createdAt: tasks.createdAt, completedAt: tasks.completedAt,
      })
      .from(tasks)
      .where(scopedToTenant(tasks, tenantId, eq(tasks.projectId, projectId), eq(tasks.archived, false), eq(tasks.source, SYSTEM_TASK_SOURCE_MANAGER)))
      .orderBy(desc(tasks.createdAt))
      .limit(20);

    // PASS HISTORY, structurally (migration 1082). The run card's English sentence used
    // to be the only copy of a pass's counters, so the frontend regexed it back apart to
    // detect the manager's load-bearing failure — a pass that COMPLETES and changes
    // nothing. `changed` is that answer as a column; `summary` is the whole
    // `ManagerRunSummary` for the pass-history chart.
    const passes = await db
      .select({
        runTaskId: managerRuns.runTaskId,
        ok: managerRuns.ok,
        changed: managerRuns.changed,
        shedStages: managerRuns.shedStages,
        summary: managerRuns.summary,
        createdAt: managerRuns.createdAt,
      })
      .from(managerRuns)
      .where(scopedToTenant(managerRuns, tenantId, eq(managerRuns.projectId, projectId)))
      .orderBy(desc(managerRuns.createdAt))
      .limit(20)
      .catch(() => []);

    // The sweep's own opt-in predicate — `managed` below and the ship policy's merge both read it.
    const managed = isProjectManaged({ tenant: tenantDefaults, project: config ?? null });
    return c.json({
      config: config ?? null,
      policy,
      /**
       * WHAT A RUN ON THIS PROJECT DOES WITH FINISHED WORK (PRD 48) — derived from `policy`
       * by the one mapper, so an agent (or the VS Code host) reads exactly what a run would
       * follow: `local` for a VS Code run (`shipMode`), `cloud` for a cloud or agent-host run
       * (always a pull request; the merge sweep decides the merge).
       */
      shipPolicy: shipPoliciesOf(policy, managed),
      /**
       * The manager's own pass history, newest first (migration 1082).
       *
       * `changed: false` on an `ok: true` pass is the finding: the manager ran, reported
       * success, and moved nothing. It used to be detectable only by regexing the run
       * card's prose, which meant the detection silently degraded on any rewording.
       */
      passes: passes.map((p) => ({
        runTaskId: p.runTaskId,
        ok: p.ok,
        changed: p.changed,
        shedStages: p.shedStages ? p.shedStages.split(',') : [],
        summary: p.summary,
        at: p.createdAt,
      })),
      /**
       * WHAT THE LAST SCHEDULED SWEEP DECIDED about this project (migration 1083).
       *
       * `stats.lastRunAt` alone could not distinguish "the work-gate found nothing to
       * do" from "the tenant is out of tokens" from "the cron never reached this
       * project" — so the diagnostics report could only name the symptom. `decision`
       * plus `reason` plus `at` is the answer; the GAP between `at` and `lastRunAt` is
       * how long the project has been declined.
       */
      lastSweep: config?.lastSweepDecision
        ? { decision: config.lastSweepDecision, reason: config.lastSweepReason ?? null, at: config.lastSweepAt ?? null }
        : null,
      /**
       * Whether the scheduled sweep will actually run this project — from the SAME
       * predicate the sweep and the pass use, never re-derived here.
       *
       * `policy.enabled` alone cannot answer it: a project with no config row folds to
       * the hardcoded `enabled: true` default, so the surface would report an active
       * manager over a project the sweep skips. A report that states health it has not
       * verified is the exact failure four diagnostics captures were spent on.
       */
      managed,
      /** Raw workspace opinions. Keep NULL distinct from a resolved built-in `false` so
       * diagnostics never present "the default is off" as "the workspace vetoed it". */
      tenantConfig: tenantDefaults ?? null,
      /** What this project inherits when its own row says nothing (the workspace tier,
       *  resolved). NOT the same as `policy`, which already includes this project's row. */
      tenantPolicy: resolveTenantManagerDefaults(tenantDefaults),
      stats: {
        total: counts?.total ?? 0,
        unscored: counts?.unscored ?? 0,
        unranked: counts?.unranked ?? 0,
        undated: counts?.undated ?? 0,
        unowned: counts?.unowned ?? 0,
        openPullRequests: prCount?.open ?? 0,
        /** Open PRs the manager has retired to a human — the pile the merge queue
         *  creates by design. Counted separately from `openPullRequests` because they
         *  need a person, not another pass. */
        blockedPullRequests: blockedPrCount?.n ?? 0,
        flagged: counts?.flagged ?? 0,
        /**
         * WHO planned this project's Epics. `tasks.decomposition_source` has been
         * recorded on every decomposition and displayed nowhere, which hid a real
         * failure: when no model answers, the decomposer degrades to the markdown
         * fallback and produces flat, thin children. A RUN of those is a
         * model-availability incident, not the AI being bad at planning — and the
         * only way to tell them apart is the count. Computed in the application
         * layer (decompositionCensus), never folded out of a list in a component.
         */
        decomposition,
        lastRunAt: config?.lastRunAt ?? null,
      },
      /** The blocked pile, RANKED by the business value of the ticket each PR would
       *  deliver — see the query. Bounded; `stats.blockedPullRequests` is the total.
       *  `reason` is parsed from the raw `detail` text here rather than in SQL, because
       *  the column is `text` and a JSON operator on it is a hard error. */
      blockedPrs: blockedPrs.map(({ detailRaw, ...pr }) => ({ ...pr, reason: parseBlockedReason(detailRaw) })),
      backlog,
      actions,
      /**
       * The manager's STANDING verdicts — the two decisions journalled only when they
       * change, so a reader can never conclude from an empty feed window that the
       * sweep found nothing. Each carries its own timestamp: an old verdict is still
       * the current answer, and how old it is, is the reader's to judge.
       */
      stateDecisions: {
        boardStaffing: boardStaffing && {
          summary: boardStaffing.summary, detail: boardStaffing.detail, createdAt: boardStaffing.createdAt,
        },
        triageLimits: triageLimits && {
          summary: triageLimits.summary, detail: triageLimits.detail, createdAt: triageLimits.createdAt,
        },
      },
      runTasks,
      autonomy,
      managerTypes,
      directives,
    });
  });

  // PUT /api/manager/:projectId — designate a manager + tune policy (managers only).
  router.put('/:projectId', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const body = await parseBody(c, ConfigBody);

    // Capture the designation BEFORE the upsert so the roster sync can move the
    // manager's role pin if the manager (or its type) changed.
    const prior = await getManagerConfigRow(db, tenantId, projectId);

    const config = await upsertManagerConfig(db, tenantId, projectId, {
      ...(body.managerRef !== undefined ? { managerRef: body.managerRef === '' ? null : body.managerRef } : {}),
      ...(body.enabled !== undefined ? { enabled: !!body.enabled } : {}),
      ...(body.prMergePolicy !== undefined ? { prMergePolicy: normalizePrMergePolicy(body.prMergePolicy) } : {}),
      ...(body.autoAssign !== undefined ? { autoAssign: !!body.autoAssign } : {}),
      ...(body.autoBusinessValue !== undefined ? { autoBusinessValue: !!body.autoBusinessValue } : {}),
      ...(body.autoPrioritize !== undefined ? { autoPrioritize: !!body.autoPrioritize } : {}),
      ...(body.autoSchedule !== undefined ? { autoSchedule: !!body.autoSchedule } : {}),
      ...(body.managerType !== undefined ? { managerType: normalizeManagerType(body.managerType) } : {}),
      ...(body.requireSignoffToComplete !== undefined ? { requireSignoffToComplete: !!body.requireSignoffToComplete } : {}),
      // 1177 — plain `!!` like the line above, not triStateBool: NOT NULL column, no tier
      // below it, so there is no "inherit" state for a null to mean.
      ...(body.coordinationRequiresManager !== undefined ? { coordinationRequiresManager: !!body.coordinationRequiresManager } : {}),
      ...(body.canary !== undefined ? { canary: !!body.canary } : {}),
      // PRD 48 (1356) — tri-state, validated by the schema: null = inherit the workspace.
      ...(body.shipMode !== undefined ? { shipMode: body.shipMode } : {}),
      // NOT coerced with `!!` — null must survive as "inherit the workspace tier", which
      // `!!null === false` would silently turn into "this project refuses merge authority".
      ...(triStateBool(body.allowAutoMerge) !== undefined ? { allowAutoMerge: triStateBool(body.allowAutoMerge) } : {}),
      // Ceremony autonomy (0365) — tri-state for the same reason as allowAutoMerge.
      ...(triStateBool(body.allowUnattendedCeremonies) !== undefined
        ? { allowUnattendedCeremonies: triStateBool(body.allowUnattendedCeremonies) } : {}),
      ...(triStateBool(body.allowAgentReassignment) !== undefined
        ? { allowAgentReassignment: triStateBool(body.allowAgentReassignment) } : {}),
      ...(triStateBool(body.allowAutoStaffLanes) !== undefined
        ? { allowAutoStaffLanes: triStateBool(body.allowAutoStaffLanes) } : {}),
      ...(triStateNumber(body.agentReassignIdleHours, AGENT_REASSIGN_IDLE_HOURS_RANGE) !== undefined
        ? { agentReassignIdleHours: triStateNumber(body.agentReassignIdleHours, AGENT_REASSIGN_IDLE_HOURS_RANGE) } : {}),
      ...(triStateNumber(body.agentReassignMaxPerSession, AGENT_REASSIGN_MAX_PER_SESSION_RANGE) !== undefined
        ? { agentReassignMaxPerSession: triStateNumber(body.agentReassignMaxPerSession, AGENT_REASSIGN_MAX_PER_SESSION_RANGE) } : {}),
    });

    // A manager is a team member: keep its roster role in lock-step with its type.
    await syncManagerRosterRole(c.env as Env, db, tenantId, projectId,
      prior ? { managerRef: prior.managerRef, managerType: prior.managerType } : null,
      { managerRef: config.managerRef, managerType: config.managerType });

    // INVALIDATE ON WRITE. The stall census classifies by the effective policy — with
    // `requireSignoffToComplete` off, an owed manifest slot is not a stall cause (0380) —
    // so a policy change silently changes every cohort in it. Its own 120s TTL would get
    // there eventually; a toggle whose effect appears two minutes later reads as a
    // toggle that did nothing. (A WORKSPACE-tier write affects every project's census and
    // cannot be invalidated by key without an unbounded fan-out, so that one does rely on
    // the TTL.)
    await invalidateStallCensus(c.env as Env, tenantId, projectId).catch((error) => {
      // Best-effort: the policy IS saved, and the census self-heals on its 120s TTL. A
      // cache-eviction miss must never turn a successful settings write into a 500.
      reportCaughtError(error, {
        source: 'presentation/routes/managerRoutes.ts',
        operation: 'invalidateStallCensus',
        context: { tenantId, projectId },
      });
    });

    const policy = await getEffectiveManagerPolicy(db, tenantId, projectId, c.env as Env);
    const tenantDefaults = await getTenantManagerDefaults(db, tenantId, c.env as Env);
    const tenantPolicy = resolveTenantManagerDefaults(tenantDefaults);
    const managed = isProjectManaged({ tenant: tenantDefaults, project: config });

    // Merge authority and the ship mode are governance: record WHO changed them on the
    // shared audit timeline, exactly as the workspace-defaults PATCH does.
    await recordActivity(c.env as Env, db, {
      tenantId,
      actor: await resolveActorFromContext(c.env as Env, db, c),
      verb: 'manager.config.update',
      targetType: 'project', targetId: projectId,
      summary: `Updated the AI Manager settings for project ${projectId} (merge authority: ${policy.allowAutoMerge ? 'granted' : 'withheld'}; ship mode: ${policy.shipMode}${policy.shipModeSource === 'project' ? '' : policy.shipModeSource === 'workspace' ? ' (workspace default)' : ' (built-in default)'}).`,
      metadata: { patch: body },
    }).catch((error) => { /* the timeline is best-effort — never fail the write */
      reportCaughtError(error, { source: 'presentation/routes/managerRoutes.ts', operation: 'recordConfigActivity' });
    });

    return c.json({ config, policy, tenantPolicy, shipPolicy: shipPoliciesOf(policy, managed) });
  });

  // POST /api/manager/:projectId/run — run the manager pass now (managers only).
  // The pass is heavy: LLM business-value scoring plus hundreds of sequential
  // neon-http round-trips across ranking, assignment, PR coordination and per-ticket
  // audits. Running it inside the request blows the Worker wall-time budget and the
  // request is evicted before it can respond — the UI hangs on "Managing…" forever.
  // Instead we kick it off in the background and acknowledge immediately; the pass
  // journals each decision to `manager_actions` as it goes, which the surface polls
  // (via GET /:projectId + /:projectId/activity) to stream live activity.
  router.post('/:projectId/run', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId');
    const userId = (c as { get(k: 'userId'): string | undefined }).get('userId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const policy = await getEffectiveManagerPolicy(db, tenantId, projectId, c.env as Env);
    if (!policy.enabled) {
      return c.json({ started: false, reason: 'disabled' as const });
    }
    // Mint/reconcile the run task before acknowledging. createManagerRunTask closes
    // any orphaned prior pass first, so a new pass never starts while older manager
    // cards still appear open.
    const runTaskId = await createManagerRunTask(db, { tenantId, projectId, policy });
    if (runTaskId != null) await publishProjectStaffingChanged(c.env as Env, tenantId, projectId); // the card's owner chip
    c.executionCtx.waitUntil((async () => {
      let summary: Awaited<ReturnType<typeof runManagerForProject>> | null = null;
      let ok = false;
      try {
        summary = await runManagerForProject(c.env as Env, db, runtimeService, {
          tenantId, projectId, submittedBy: composeDispatcherLabel('manager', userId ?? 'human'), runTaskId,
        });
        ok = true;
      } catch (error) {
        /* the pass is best-effort + idempotent; a failure just means the next run
           (manual or cron) resumes where this left off. */
      
        reportCaughtError(error, { source: "presentation/routes/managerRoutes.ts", operation: "createManagerRoutes" });
      }
      if (runTaskId != null) {
        await finalizeManagerRunTask(db, {
          taskId: runTaskId,
          ok,
          // Supplied so the structured `manager_runs` row (1082) is written without a
          // second tenant lookup on the finalize path.
          tenantId,
          // An all-zero summary for a pass that threw before producing one. Every field
          // of ManagerRunSummary must appear: the compiler is the only thing that
          // catches a new counter being added without a zero here, and a missing one
          // would surface as an undefined count on the run card.
          summary: summary ?? {
            projectId, skipped: !ok, scored: 0, ranked: 0, scheduled: 0, assigned: 0,
            prsMerged: 0, dispatched: 0, audited: 0, flagged: 0, remediated: 0, remediationDeferred: 0,
            stalled: 0, unstuck: 0, escalated: 0, stallsResolved: 0, staleRunTasksClosed: 0,
            censusStalled: 0, censusTopCause: null, systemicFindings: 0, systemicTicketsCreated: 0,
            truncated: [],
          },
        });
      }
    })());
    return c.json({ started: true });
  });

  /**
   * POST /api/manager/:projectId/blocked-prs/close — clear the retired-PR pile.
   *
   * The pile the merge queue creates by design is RANKED on the overview and, until now,
   * could only be worked one PR at a time on the provider. This is the doing half. It is
   * deliberately NOT a "close everything blocked" switch: the use case re-verifies
   * server-side that each ticket is actually done, so the only PRs it can close are the
   * ones whose work has already landed another way.
   *
   * MANAGER+ because closing a pull request is irreversible from our side — the same bar
   * the merge-authority policy sits behind.
   */
  router.post('/:projectId/blocked-prs/close', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId');
    const userId = (c as { get(k: 'userId'): string | undefined }).get('userId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const { prIds } = await parseBody(c, ClosePrsBody);
    const result = await closeRetiredPullRequests(c.env as Env, db, {
      tenantId, projectId, prIds, actorId: userId ?? null,
    });
    return c.json({ ...result, max: MAX_BULK_CLOSE });
  });

  // POST /api/manager/:projectId/coach — the human coaches the manager (managers only).
  // Two modes share one entry:
  //   • mode 'directive' (default) — STANDING guidance the background pass honors on
  //     EVERY run (see ManagerService's composed directive). `scope: 'tenant'` applies it
  //     to every project the manager runs; default is this project. `expiresInDays`
  //     time-boxes it so it self-retires.
  //   • mode 'task' — a DISCRETE task the manager executes ONCE (owned by the designated
  //     manager, dispatchable) — the "assign a task to the manager" half of a session.
  // Either way it is recorded to the manager feed + the unified audit timeline.
  router.post('/:projectId/coach', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId');
    const userId = (c as { get(k: 'userId'): string | undefined }).get('userId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const body = await parseBody(c, CoachBody);
    const directive = (body.directive ?? '').trim();
    if (directive.length < 3) return c.json({ error: 'directive is required' }, 400);
    const mode = body.mode === 'task' ? 'task' : 'directive';
    const actor = await resolveActorFromContext(c.env as Env, db, c);

    // mode 'task' — spawn a one-off ticket the manager executes once.
    if (mode === 'task') {
      const taskId = await createManagerCoachingTask(c.env as Env, db, runtimeService, {
        tenantId, projectId, directive, createdBy: userId ?? null,
      });
      // Null only for a short directive or a foreign project — both refused above.
      if (taskId == null) throw new Error('createManagerCoachingTask returned no task for an owned project');
      await recordManagerAction(db, {
        tenantId, projectId, taskId, actionType: 'flag',
        summary: `Coaching task: “${directive.slice(0, 200)}”.`,
      });
      await recordActivity(c.env as Env, db, {
        tenantId, projectId, actor,
        verb: 'manager.coach',
        targetType: 'task', targetId: taskId,
        summary: `Assigned the manager a task: ${directive.slice(0, 280)}`,
        metadata: { mode: 'task' },
      });
      return c.json({ mode: 'task', taskId, started: true });
    }

    // mode 'directive' — standing guidance, optionally scoped tenant-wide + time-boxed.
    const scopeProjectId = body.scope === 'tenant' ? null : projectId;
    const days = Number(body.expiresInDays);
    const expiresAt = Number.isFinite(days) && days > 0
      ? new Date(Date.now() + Math.min(365, days) * 86_400_000)
      : null;

    const id = await addManagerDirective(db, {
      tenantId, projectId: scopeProjectId, directive, createdBy: userId ?? null, source: 'coach', expiresAt,
    });
    if (!id) throw new Error('manager_directives insert returned no row');

    // Surface it in the manager feed + the cross-surface audit timeline.
    await recordManagerAction(db, {
      tenantId, projectId, actionType: 'flag',
      summary: `Coaching: “${directive.slice(0, 200)}”${scopeProjectId == null ? ' (workspace-wide)' : ''}.`,
    });
    await recordActivity(c.env as Env, db, {
      tenantId, projectId: scopeProjectId ?? projectId,
      actor,
      verb: 'manager.coach',
      targetType: 'project', targetId: projectId,
      summary: `Coached the manager: ${directive.slice(0, 280)}`,
      metadata: { scope: scopeProjectId == null ? 'tenant' : 'project', mode: 'directive', expiresAt: expiresAt?.toISOString() ?? null },
    });
    return c.json({ mode: 'directive', id, started: true });
  });

  // GET /api/manager/:projectId/directives — the standing coaching directives.
  router.get('/:projectId/directives', async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const directives = await listManagerDirectives(db, tenantId, projectId, limitParam(c.req.query('limit'), 50, 500));
    return c.json({ directives });
  });

  // PATCH /api/manager/:projectId/directives/:id — retire a directive (managers only).
  router.patch('/:projectId/directives/:id', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    const directiveId = c.req.param('id');
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const body = await parseBody(c, DirectiveStatusBody);
    const status: ManagerDirectiveStatus = body.status === 'done' ? 'done' : 'dismissed';
    const ok = await setManagerDirectiveStatus(db, tenantId, directiveId, status);
    if (!ok) return c.json({ error: 'directive not found' }, 404);
    return c.json({ ok: true, status });
  });

  // GET /api/manager/:projectId/activity — the decision audit feed.
  router.get('/:projectId/activity', async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const limit = limitParam(c.req.query('limit'), 50, 500);
    const actions = await listManagerActions(db, tenantId, projectId, limit);
    return c.json({ actions });
  });

  // GET /api/manager/:projectId/stalls — the STUCK-TICKET REGISTER (0367).
  //
  // What the manager currently cannot finish, why, what it has tried, and which ones
  // it has handed back to a human. Distinct from /activity, which is the stream of
  // decisions taken: this is the standing list of work that is not moving. Read-only
  // and served through the shared read-through cache (the manager pass invalidates it
  // on every write), so a polled panel never reaches the database.
  router.get('/:projectId/stalls', async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const register = await getStallRegister(c.env as Env, db, { tenantId, projectId });
    return c.json(register);
  });

  // GET /api/manager/:projectId/census — the FULL-COVERAGE stall census (0373).
  //
  // /stalls is the per-ticket register, and it is bounded by what the deep triage stage
  // has had budget to diagnose (max 12 tickets per project per pass). That bound made
  // the register's own `byCause` summary a sample rather than a census — measured on one
  // tenant, 755 stalled tickets against 44 register rows, with the sample's top cause
  // reading `unknown` while the true largest cohort was 313 tickets sharing one cause.
  //
  // This endpoint answers the question the register cannot: across EVERY ticket, what is
  // stuck and what do they share? Plus the systemic findings the manager has raised from
  // it — a cohort it judged a platform defect, with the ticket it filed. Read-only and
  // served through the shared read-through cache (the manager pass invalidates it), so a
  // polled panel never reaches the database.
  router.get('/:projectId/census', async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const [census, findings] = await Promise.all([
      getStallCensus(c.env as Env, db, { tenantId, projectId }),
      listSystemicFindings(db, { tenantId, projectId }),
    ]);
    return c.json({ ...census, findings });
  });

  // GET /api/manager/:projectId/digest — WHAT DID YOU AND THE TEAM ACCOMPLISH TODAY.
  //
  // The counters on the rest of this surface describe the BOARD's standing state
  // (679 tickets, 373 coverage gaps) — properties that barely move day to day and
  // answer no question a person actually arrives with. This endpoint answers the one
  // they do: what finished, who finished it, what the manager itself decided, and what
  // it handed back. See `dailyDigest` for how the six unjoined sources combine.
  //
  // `tz` is the caller's UTC offset in MINUTES (`-new Date().getTimezoneOffset()`), so
  // "today" is the reader's day rather than UTC's. Read-only, served through the shared
  // read-through cache keyed by that day boundary; the manager pass invalidates it.
  router.get('/:projectId/digest', async (c) => {
    const tenantId = c.get('tenantId');
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }
    // A missing/garbage offset degrades to UTC inside dayWindow rather than 400-ing:
    // a digest for the wrong midnight is still a digest, and refusing to answer would
    // be a worse failure than a few hours of skew.
    const tz = Number(c.req.query('tz'));
    const config = await getManagerConfigRow(db, tenantId, projectId).catch(() => null);
    const digest = await getDailyDigest(c.env as Env, db, {
      tenantId, projectId,
      tzOffsetMinutes: Number.isFinite(tz) ? tz : 0,
      lastRunAt: config?.lastRunAt ?? null,
    });
    return c.json(digest);
  });

  // GET /api/manager/:projectId/chat — ASK THE MANAGER.
  //
  // Resolves (creating on first access) the project's ONE manager chat and says WHO
  // answers in it. The client then drives the conversation through the ordinary Brain
  // chat endpoints — post a message, request the addressed agent's reply, read the
  // transcript — because this IS an ordinary Brain chat. Nothing about holding the
  // manager to account needs a second messaging stack, and building one would have
  // meant a second transcript, a second reply loop and a second tool trace to keep in
  // step with the first.
  //
  // NOT role-gated. Asking what got done is reading, not managing, and the person who
  // most needs the answer is often not the one who may run a pass — the same reasoning
  // that keeps "Copy diagnostics" ungated. The manager answers with the caller's OWN
  // permissions (agentReply executes tools under the triggering user's token), so it can
  // never surface work the asker could not already see.
  router.get('/:projectId/chat', async (c) => {
    const tenantId = c.get('tenantId');
    const userId = (c as { get(k: 'userId'): string | undefined }).get('userId') ?? null;
    const projectId = Number(c.req.param('projectId'));
    if (!Number.isFinite(projectId) || !(await ownProject(tenantId, projectId))) {
      return c.json({ error: 'Project not found' }, 404);
    }

    const [chat, voice] = await Promise.all([
      brainService.getOrCreateManagerChat(tenantId, userId, projectId),
      resolveManagerVoice(c.env as Env, db, { tenantId, projectId }),
    ]);
    if ('error' in chat) return c.json({ error: chat.error }, 404);

    // A voice of null means this tenant has no manager agent at all and provisioning
    // could not repair it. Return the chat anyway rather than 500-ing: the transcript is
    // still readable, and the client renders an explicit "nobody can answer yet" state
    // instead of an input box whose Send button would silently do nothing.
    return c.json({
      chatId: chat.id,
      agentRef: voice?.agentRef ?? null,
      agentName: voice?.name ?? null,
      designated: voice?.designated ?? false,
    });
  });

  return router;
}
