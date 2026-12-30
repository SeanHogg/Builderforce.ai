/**
 * evaluateTaskAutoRun — the SINGLE source of truth for "should this ticket auto-run,
 * and if not, exactly why". One read-only evaluation reused by:
 *   • the autonomous trigger ({@link maybeAutoRunOnLaneEntry}) — acts on `canRunNow`,
 *   • the board triage diagnostic (`GET /api/tasks/:id/autorun-diagnostics`) — shows
 *     the reason so a stuck "pending" ticket is explainable instead of mysterious,
 *   • the manual "Run now" action (`POST /api/tasks/:id/run-now`) — uses `candidate`
 *     to dispatch AS the right agent even on a human-gated lane (an explicit human
 *     click is itself the approval).
 *
 * Keeping the lane-resolution + decision in ONE place means the trigger and the
 * diagnostic can never disagree about whether a ticket runs — the triage UI shows
 * precisely the condition the trigger evaluates.
 *
 * The reasons and their sentences are `autoRunReasons.ts`; the breaker and cooldown are `rerunBackoff.ts`.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import { and, asc, eq } from 'drizzle-orm';
import { swimlanes, swimlaneRequirements, tasks } from '../../infrastructure/database/schema';
import { forLane, laneAgentAssignments } from './laneAgentAssignments';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getTenantTokenAvailability } from '../llm/tenantTokenAvailability';
import { resolveArtifactsForCloudAgents } from '../artifact/resolveArtifacts';
import { isAgentRefRoleCapable } from '../kanban/roleCapability';
import { resolveManagedProducer } from '../kanban/managedLaneRoles';
import {
  decideLaneAutoRun, normalizeLaneAgentRuntime, withOwnerAgentFallback,
  type LaneAgentLike, type LaneAgentRuntime, type LaneAutoRunDecision,
} from './laneAutoRun';
import { findCanonicalBoard } from './canonicalBoard';
import { enforceLaneRequirements } from './laneRequirementGate';
import { TicketAuditService } from '../audit/ticketAuditService';
import { isUnapprovedFeedbackTask } from '../feedback/feedbackSpec';
import { isReviewLane } from '../task/taskLifecycle';
import type { RuntimeService } from '../runtime/RuntimeService';
import { TaskStatus } from '../../domain/shared/types';
import { findLiveExecution } from '../runtime/liveExecutionStatus';
import type { ExecutionReadMemo } from '../runtime/executionReadMemo';
import { agentExecutionEnabledCached } from '../runtime/agentExecutionGate';
import type { AutoRunReason } from './autoRunReasons';
import {
  assessRerunBackoff, MAX_AUTONOMOUS_RUNS_PER_TASK, MAX_CONSECUTIVE_AUTORUN_FAILURES,
} from './rerunBackoff';

/** Parse a swimlane assignment's `required_capabilities` JSON-text column. */
export function parseRequiredCapabilities(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim());
  } catch {
    return [];
  }
}

// Manifest slot states that still owe work live in the ONE shared classification
// (`kanban/participantStates`) — a completed/waived/skipped producer must not be
// re-dispatched for the same stage.

/**
 * The role-attributed run a lifecycle-managed stage would start.
 *
 * On a managed board the Assignee is the Coordinator, never the per-stage executor
 * (PRD §5.5), and the dispatcher REFUSES any payload without a role. So "which agent"
 * is not a sufficient answer here — the verdict has to carry the role too, and it has
 * to be a role `authorizeManagedTaskExecution` will accept. Both sides read the same
 * resolver (`kanban/managedLaneRoles.ts`), which is what makes that guaranteed rather
 * than hoped for.
 */
export interface ManagedRoleAttribution {
  roleKey: string;
  agentRef: string;
  /** Whether the ticket's own manifest named the producer, or the lane's staffing did. */
  source: 'manifest' | 'lane_agent' | 'roster';
  /** Every role this stage authorizes for this ticket — reported for the gate snapshot. */
  authorizedRoleKeys: string[];
}

export interface AutoRunEvaluation {
  /**
   * The lane this verdict is ABOUT — read live from `tasks.status`, not the
   * `args.status` the caller supplied.
   *
   * Callers hand in a status they read at some earlier point: the autonomous sweep
   * snapshots hundreds of rows and then dispatches them one at a time, so by the
   * time a ticket is evaluated it may have moved. Trusting that snapshot evaluated
   * the WRONG LANE'S gate — measured on task 683, whose completed runs advanced it
   * into a human-gated `in_review` while the sweep, still holding `in_progress`,
   * evaluated the auto-gated Implementation lane, dispatched through the human gate,
   * and dragged the ticket BACK to `in_progress` (8 backward hops, 17 autonomous, 0
   * human — a review loop that could never converge). Re-reading the row costs
   * nothing (the same query already loads the owner + source) and makes the human
   * gate unbypassable by a stale snapshot.
   */
  status: string;
  /** The ticket's owner agent (tasks.assigned_agent_ref), if any. */
  assignedAgentRef: string | null;
  laneResolved: boolean;
  isTerminalLane: boolean;
  laneGate: 'auto' | 'human' | null;
  /** Agent refs explicitly staffed on the lane (excludes the owner fallback). */
  staffedAgentRefs: string[];
  /** The gate-respecting autonomy decision (drives {@link maybeAutoRunOnLaneEntry}). */
  decision: LaneAutoRunDecision;
  /**
   * The agent a MANUAL "Run now" would dispatch as — the first candidate (lane
   * staffing, then owner) that satisfies its capability requirement, IGNORING the
   * lane gate (an explicit human click overrides a 'human' gate). Null when no
   * agent at all can run the ticket.
   */
  candidate: { agentRef: string; model?: string; runtime?: LaneAgentRuntime; target?: string } | null;
  /** A live (pending/submitted/running/paused) execution already on the ticket. */
  liveExecution: { id: number; status: string } | null;
  /** True when autonomy would dispatch right now with no further input. */
  canRunNow: boolean;
  reason: AutoRunReason;
  /** Milliseconds still owed on the per-ticket re-run cooldown (0 when none).
   *  Non-zero only alongside `reason: 'cooldown_active'` — surfaced so the triage
   *  UI can say WHEN the ticket resumes rather than just that it is waiting. */
  cooldownRemainingMs: number;
  /**
   * The ticket's most-recent consecutive UNPRODUCTIVE runs — failed, or completed having shipped nothing ({@link trailingUnproductiveStreak}).
   *
   * Reported even when it did not decide the verdict, because it is the fact that
   * distinguishes "nothing has tried" from "something is retrying an identical
   * failure". A ticket showing `human_gate` with a streak of 60 is a RETRY STORM
   * that some dispatcher is driving past the breaker — a diagnosis the bare reason
   * cannot express, and one that previously took a source dive to reach.
   */
  consecutiveFailures: number;
  /** {@link MAX_CONSECUTIVE_AUTORUN_FAILURES} — shipped so a reader can compare the
   *  streak to the threshold without knowing (or duplicating) the server constant. */
  failureBreakerAt: number;
  /**
   * The WORKSPACE-level token verdict, when it was resolved — see
   * {@link resolveTenantTokenGate} for why it is resolved lazily.
   *
   * Null means "not consulted" (some earlier gate already decided), NOT "fine".
   * Present-and-exhausted is the fact that explains a ticket sitting idle for days
   * with an open lane gate and a qualified agent: the autonomous sweep skips a
   * token-blocked tenant WHOLESALE, above the trigger, so not one per-ticket skip
   * row is ever written and the ticket's chain of custody shows an unbroken gap.
   * Reporting it here is what turns that silence into an answer.
   */
  tenantTokens: TenantTokenVerdict | null;
  /**
   * TRUE when the ticket sits on a lifecycle-managed board — the fact that decides
   * whether a dispatch must be role-attributed. Reported even when it did not change the
   * verdict, because a gate snapshot that omits it cannot explain why an apparently
   * staffed, auto-gated ticket never ran.
   */
  lifecycleManaged: boolean;
  /**
   * The role-attributed run a managed stage would start, or null when none resolves
   * (which is exactly `managed_no_role`). Always null on an unmanaged board.
   *
   * The TRIGGER reads this to dispatch through `requestRoleRun` instead of the bare
   * dispatcher — the whole point of the verdict on a managed board.
   */
  managedRole: ManagedRoleAttribution | null;
  /**
   * The roles this managed stage AUTHORIZES but could not bind to an agent — i.e. exactly
   * what has to be staffed for `managed_no_role` to stop firing.
   *
   * Carried separately from {@link managedRole} because that field is null in precisely
   * the case a reader needs this one: when no producer resolves, the authority decision
   * (and with it the names of the unfillable roles) was computed and then discarded. The
   * manager could therefore see THAT a stage had no role-capable participant but never
   * WHICH role was missing, so its only available remedy was to re-run the same gate
   * against the same empty roster — 447 tickets doing that every five minutes. Naming the
   * role is what lets `staffUnfilledRole` fill it.
   *
   * Empty on an unmanaged board, and empty when a producer DID resolve.
   */
  unfilledRoleKeys: string[];
  /**
   * When {@link reason} is `lane_requirement_gate`: the roles that still owe a verdict
   * or a deliverable on this stage.
   *
   * The recorded skip could already name the reviewers it DISPATCHED; it could never
   * name the outstanding verdict PER ROLE, which is the one fact an operator looking at
   * a ticket held in review actually needs. Empty for every other reason.
   */
  requirementGateRoles: string[];
}

/** The workspace token verdict as a ticket-level reader needs it: blocked or not,
 *  which window blew, and the usage/limit pair that proves it. */
export interface TenantTokenVerdict {
  hasTokens: boolean;
  reason: 'daily_exhausted' | null;
  usageToday: number;
  dailyLimit: number;
  effectivePlan: PlanTier;
}

/**
 * Pure classifier for a RESOLVED, non-terminal lane: turn the gate + decision +
 * guards into the triage reason and whether autonomy fires now. Mirrors the
 * trigger's priority order exactly (gate → no-agent/mismatch → loop guard → live
 * run → run). Split out so the verdict is unit-tested without a DB.
 */
export function classifyResolvedAutoRun(input: {
  gate: 'auto' | 'human';
  decisionAutoRun: boolean;
  hasCapabilityMismatch: boolean;
  sameLaneReentry: boolean;
  hasLiveExecution: boolean;
  /**
   * LIFECYCLE-MANAGED stage whose PRODUCTION is already delivered — every producer slot
   * on it is satisfied (`isStageProductionDischarged`). No producer run is owed, so the
   * stage is held on its outstanding sign-off(s): `lane_requirement_gate`, the reason
   * that already means "a required role's verdict is owed before the lane's agent runs".
   *
   * Ranked above `managed_no_role` because it is the reason that role is null: reporting
   * a delivered stage as an unbound role is what would send the staffing ladder after a
   * gap that does not exist. Before this existed the stage was not null at all — the
   * generic producer pick re-chose the role that had just finished, and ticket #2180's
   * Business Analyst was dispatched seven more times after completing its slot.
   */
  stageDischarged?: boolean;
  /**
   * LIFECYCLE-MANAGED board with no role-attributed producer for this stage. Ranked
   * directly under the human gate and ABOVE `no_agent`, because it is a strictly more
   * specific answer: `no_agent` tells an operator to staff the lane or assign an owner,
   * and on a managed board assigning an owner does nothing at all (the assignee is the
   * Coordinator). Reporting the generic reason is what made 675 tickets look like a
   * staffing problem while the real one was that no dispatch could be attributed.
   */
  managedNoRole?: boolean;
  /**
   * The stronger, more specific half of {@link managedNoRole}: the stage authorizes NO
   * role at all, because it declares no requirement and staffs no agent.
   *
   * Split out because the two demand OPPOSITE repairs and were being reported as one.
   * `managed_no_role` means a named role failed to bind — the manager can staff it, and
   * its whole staffing ladder is keyed on that role's key. `lane_unconfigured` means there
   * is no role to name, so that ladder has nothing to work with and reports a gap it
   * cannot close. Measured on project 11 (2026-07-31): 306 tickets read `managed_no_role`,
   * of which 299 were in `backlog` and 10 in `blocked` — lanes nobody had ever configured.
   * Reporting them as a failed binding sent every reader after a staffing problem that did
   * not exist, and hid the ~8 tickets that genuinely had one.
   */
  managedLaneUnconfigured?: boolean;
  /** Consecutive most-recent UNPRODUCTIVE runs on the ticket (see {@link trailingUnproductiveStreak}). */
  consecutiveFailures?: number;
  /** Cooldown still owed since the last unproductive run (see {@link autoRunCooldownRemainingMs}). */
  cooldownRemainingMs?: number;
  /** TOTAL runs the ticket has ever had, for the {@link MAX_AUTONOMOUS_RUNS_PER_TASK}
   *  ceiling. Reported here as well as enforced at the dispatcher because a triage view
   *  that answers `will_run` for a ticket the dispatcher then refuses is the exact
   *  two-readings-of-one-rule bug this evaluator exists to prevent. Omitted = unknown,
   *  which never blocks. */
  totalRuns?: number;
}): { reason: AutoRunReason; canRunNow: boolean } {
  if (input.gate === 'human') return { reason: 'human_gate', canRunNow: false };
  if (input.stageDischarged) return { reason: 'lane_requirement_gate', canRunNow: false };
  // The more specific reading first: "there is no role here" outranks "no role bound".
  if (input.managedLaneUnconfigured) return { reason: 'lane_unconfigured', canRunNow: false };
  if (input.managedNoRole) return { reason: 'managed_no_role', canRunNow: false };
  if (!input.decisionAutoRun) return { reason: input.hasCapabilityMismatch ? 'capability_mismatch' : 'no_agent', canRunNow: false };
  // The loop guard and the live-run guard are DIFFERENT facts and now say so. Both
  // used to report `already_running`, which made a report claiming a live run while
  // its own gate snapshot printed `liveExecution: (none)` — a self-contradiction the
  // reader can only resolve by reading this function. A re-entry skip means nothing
  // is executing; it means the run that just ended already served this lane.
  if (input.sameLaneReentry) return { reason: 'same_lane_reentry', canRunNow: false };
  if (input.hasLiveExecution) return { reason: 'already_running', canRunNow: false };
  // Circuit-breaker: a ticket that would otherwise auto-run but whose last N runs all
  // failed is halted so autonomy stops re-dispatching an identically-failing run. A
  // human Run-now still overrides (it dispatches off `candidate`, not `canRunNow`).
  // Lifetime ceiling before the streak breaker, matching `assessRerunBackoff`'s ordering:
  // it is the reason that never clears, and the only one that sees a ticket whose runs
  // all succeed and is simply being re-picked forever.
  if ((input.totalRuns ?? 0) >= MAX_AUTONOMOUS_RUNS_PER_TASK) return { reason: 'run_cap_exhausted', canRunNow: false };
  if ((input.consecutiveFailures ?? 0) >= MAX_CONSECUTIVE_AUTORUN_FAILURES) return { reason: 'run_cap_exhausted', canRunNow: false };
  // Per-ticket re-run cooldown: a ticket whose last run failed backs off (doubling
  // per consecutive failure) before autonomy re-dispatches it, so a transient cause
  // gets wall-clock time to clear instead of being retried on the next 5-min tick.
  // Checked AFTER the breaker so a halted ticket reports the stronger reason. A human
  // Run-now dispatches off `candidate`, not `canRunNow`, so it still overrides.
  if ((input.cooldownRemainingMs ?? 0) > 0) return { reason: 'cooldown_active', canRunNow: false };
  return { reason: 'will_run', canRunNow: true };
}

/**
 * Resolve the lane the ticket sits in, the agents that could work it (lane
 * staffing + the ticket owner as a fallback), the autonomy decision, and any live
 * run — returning a structured, explainable verdict. Pure-ish: only reads (plus
 * the orphan-reap-on-read that `listByTask` already performs, which is idempotent).
 */
export async function evaluateTaskAutoRun(
  db: Db,
  runtimeService: RuntimeService,
  args: {
    tenantId: number; projectId: number; taskId: number; status: string; originLaneKey?: string;
    /** Pre-resolved workspace token verdict, when the caller already has one (the
     *  autonomous sweep resolves it once per tenant before its candidate loop). Skips
     *  the lookup below — the DECISION still lives here, only the input is reused. */
    tenantTokens?: TenantTokenVerdict;
    /** Serves the token gate's tenant-stable lookups through the read-through cache. */
    env?: Env;
    /**
     * Request-scoped memo of the ticket's execution rows (DISP-R1). When the caller
     * will dispatch straight after this evaluation, passing one makes the two share
     * a single query instead of issuing the same one twice. It shares ROWS only —
     * the dispatcher re-derives the breaker verdict from them itself.
     */
    execMemo?: ExecutionReadMemo;
    /**
     * Skip the read-only lane-requirement probe. For the ONE caller that enforces the
     * real gate immediately after this evaluation ({@link ./laneEntryTrigger}) — probing
     * there would both double the reads and let a probe disagree with the authoritative
     * enforcement inside a single tick. Every read-only caller leaves it unset.
     */
    skipRequirementProbe?: boolean;
  },
): Promise<AutoRunEvaluation> {
  const [taskRow] = await db
    .select({
      assignedAgentRef: tasks.assignedAgentRef, source: tasks.source, status: tasks.status,
      // Scope for a managed stage's requirement applicability — the same one query, so
      // resolving the authorized role set costs no extra round-trip here.
      taskType: tasks.taskType, actionType: tasks.actionType,
    })
    .from(tasks)
    .where(eq(tasks.id, args.taskId))
    .limit(1);
  const assignedAgentRef = taskRow?.assignedAgentRef ?? null;
  // THE LANE, live. `args.status` is only the caller's expectation — see the
  // `status` field doc on {@link AutoRunEvaluation} for the stale-snapshot bug this
  // closes. Falls back to the caller's value only when the row is gone.
  const status = taskRow?.status ?? args.status;

  const base = (over: Partial<AutoRunEvaluation> & { reason: AutoRunReason }): AutoRunEvaluation => ({
    status,
    assignedAgentRef,
    laneResolved: false,
    isTerminalLane: false,
    laneGate: null,
    staffedAgentRefs: [],
    decision: { autoRun: false },
    candidate: null,
    liveExecution: null,
    canRunNow: false,
    cooldownRemainingMs: 0,
    consecutiveFailures: 0,
    failureBreakerAt: MAX_CONSECUTIVE_AUTORUN_FAILURES,
    tenantTokens: null,
    lifecycleManaged: false,
    managedRole: null,
    unfilledRoleKeys: [],
    requirementGateRoles: [],
    ...over,
  });

  // System/coordination chores (e.g. an AI Manager "Backlog management pass" task)
  // are assigned to the manager agent for board VISIBILITY, but they are not codeable
  // work — a coding agent must never pick one up and try to "execute" it. This single
  // guard covers every dispatch entry point (lane trigger, mechanical sweep, manager
  // dispatch pass, manual Run-now) since they all resolve through here.
  if (taskRow?.source === 'manager') return base({ reason: 'not_executable' });

  // An EXTERNAL REQUEST gathered by a feedback collector: someone outside the
  // delivery team asked for something. It is real work, but nobody has agreed to
  // do it yet — so it is inert until a human accepts it in the feedback triage
  // queue (which flips the marker to `feedback_approved` and lets it behave like
  // ordinary work). Sitting BEFORE lane/agent resolution, and returning a null
  // `candidate`, this blocks EVERY dispatch entry point including manual Run-now:
  // approving the request IS the human's explicit go, so a second override here
  // would just be a way to skip the gate by accident.
  if (isUnapprovedFeedbackTask(taskRow?.source)) return base({ reason: 'pending_approval' });

  // Done / terminal status: the ticket is finalized (commit + PR), never auto-run.
  if (status === TaskStatus.DONE) return base({ reason: 'terminal_lane', isTerminalLane: true });

  // The WORKSPACE switch, before any lane or agent resolution: when a manager has turned
  // agent execution off, nothing may start — and answering `will_run` here is what let
  // every lane entry signal the cron gate and every sweep dispatch a run that
  // `RuntimeService.submit` then refused, tick after tick (see agentExecutionGate.ts).
  if (!(await agentExecutionEnabledCached(args.env, db, args.tenantId))) return base({ reason: 'execution_disabled' });

  const board = await findCanonicalBoard(db, args.projectId, args.tenantId);
  if (!board) return base({ reason: 'no_board' });

  const [lane] = await db
    .select({ id: swimlanes.id, gate: swimlanes.gate, isTerminal: swimlanes.isTerminal })
    .from(swimlanes)
    .where(and(eq(swimlanes.boardId, board.id), eq(swimlanes.key, status)))
    .limit(1);
  if (!lane) return base({ reason: 'no_lane' });

  const gate: 'auto' | 'human' = lane.gate === 'human' ? 'human' : 'auto';
  if (lane.isTerminal) return base({ reason: 'terminal_lane', laneResolved: true, isTerminalLane: true, laneGate: gate });

  const rows = await db
    .select({
      agentRef: laneAgentAssignments.agentRef,
      model: laneAgentAssignments.model,
      requiredCapabilities: laneAgentAssignments.requiredCapabilities,
      // The BACKPLANE the operator staffed. Not reading these two columns is what made
      // every lane agent a cloud agent on the drag path, however it was configured.
      runtime: laneAgentAssignments.runtime,
      target: laneAgentAssignments.target,
    })
    .from(laneAgentAssignments)
    .where(forLane(lane.id));

  // Resolve an agent's capabilities when the GATE needs them (an explicit
  // requirement) OR when the ROUTER does (more than one candidate to rank). A
  // single-agent lane still costs zero extra lookups — there is nothing to weigh.
  const parsedRows = rows.map((r) => ({ r, requiredCapabilities: parseRequiredCapabilities(r.requiredCapabilities) }));
  const needsCapabilities = (r: (typeof rows)[number], required: string[]): r is (typeof rows)[number] & { agentRef: string } =>
    (required.length > 0 || rows.length > 1) && !!r.agentRef;
  const capabilityRefs = parsedRows.filter(({ r, requiredCapabilities }) => needsCapabilities(r, requiredCapabilities)).map(({ r }) => r.agentRef as string);
  // All staffed agents resolve together: the task and assignment reads run once per lane, not once per agent.
  const resolvedByRef: Map<string, { skills: string[]; personas: string[] }> = capabilityRefs.length
    ? await resolveArtifactsForCloudAgents(db, { tenantId: args.tenantId, taskId: args.taskId }, capabilityRefs).catch(() => new Map())
    : new Map();
  const laneAgents = parsedRows.map(({ r, requiredCapabilities }): LaneAgentLike => {
    let capabilities: string[] | undefined;
    if (needsCapabilities(r, requiredCapabilities)) {
      const resolved = resolvedByRef.get(r.agentRef) ?? { skills: [], personas: [] };
      capabilities = [...resolved.skills, ...resolved.personas];
    }
    return {
      agentRef: r.agentRef,
      model: r.model,
      requiredCapabilities,
      capabilities,
      runtime: normalizeLaneAgentRuntime(r.runtime),
      target: r.target,
    };
  });
  const staffedAgentRefs = laneAgents.map((a) => a.agentRef).filter((r): r is string => !!r);

  // The lane's required PRODUCER role (a role requirement with owner/contributor
  // responsibility), if any — used to role-gate BOTH the owner fallback AND the
  // explicitly-staffed lane agents (#467). On a lifecycle-managed board the producer
  // is a manifest-named ref rather than a role key, so this role gate applies to
  // simple boards only (the managed path resolves the producer from the manifest).
  let producerRoleKey: string | null = null;
  if (!board.lifecycleManaged) {
    const reqRows = await db
      .select({ ref: swimlaneRequirements.ref, responsibility: swimlaneRequirements.responsibility, position: swimlaneRequirements.position })
      .from(swimlaneRequirements)
      .where(and(eq(swimlaneRequirements.swimlaneId, lane.id), eq(swimlaneRequirements.kind, 'role'), eq(swimlaneRequirements.isRequired, true)))
      .orderBy(asc(swimlaneRequirements.position));
    const producer = reqRows.find((r) => r.responsibility == null || r.responsibility === 'owner' || r.responsibility === 'contributor');
    producerRoleKey = producer?.ref ?? null;
  }

  // Role-gate explicitly-staffed lane agents, the SAME guardrail as the owner fallback
  // below (#467). A lane staffed with a wrong-role agent (e.g. a designer pinned to an
  // Implementation lane) must not auto-run just because it matches the capability tags;
  // filter it out so the lane surfaces `no_agent` and the manager resolves the right
  // producer instead of burning failing runs. `staffedAgentRefs` keeps the full set for
  // skip-telemetry so a filtered-out staffing is still visible.
  let qualifiedLaneAgents = laneAgents;
  if (producerRoleKey) {
    const roleCapable = await Promise.all(laneAgents.map((a) =>
      a.agentRef ? isAgentRefRoleCapable(db, args.tenantId, a.agentRef, producerRoleKey, args.projectId, args.env) : Promise.resolve(true)));
    qualifiedLaneAgents = laneAgents.filter((_, i) => roleCapable[i]);
  }

  // Owner-fallback guardrail — the #467 fix. If this lane has a required PRODUCER role,
  // the ticket owner may be used as the auto-run fallback ONLY when it is actually
  // capable of that role. A Product Manager owner must never auto-run an Implementation
  // stage as the coder; suppressing the fallback surfaces the lane as `no_agent` so the
  // Coordinator/manager resolves the right producer instead of burning failing runs.
  // ── LIFECYCLE-MANAGED BOARD: the verdict must name a ROLE, or there is no verdict ──
  //
  // A managed dispatch is refused unless its payload carries a role the stage authorizes
  // (`authorizeManagedTaskExecution`). Resolving "which agent" alone therefore produced a
  // verdict the dispatcher could only throw on — `will_run` followed by an `auto_run_error`
  // every sweep, with no execution row, so no failure, so no breaker, forever. The role
  // and the agent are resolved TOGETHER here, from the same authority the guard enforces.
  //
  // A review lane is excluded deliberately: the reviewer round-trip belongs to the lane
  // requirement gate (which dispatches it AS a role and blocks this path), and letting the
  // manifest producer run here would be the author grading its own homework — the same
  // no-self-review guarantee the owner fallback has always had.
  let managedRole: ManagedRoleAttribution | null = null;
  let unfilledRoleKeys: string[] = [];
  // The authority TIER, kept for the same reason `unfilledRoleKeys` is: it is what
  // separates "no role bound" from "no role exists here", and discarding it made those two
  // opposite repairs indistinguishable. Null when the resolution never ran or failed —
  // which must NOT read as `none`, or a failed read becomes the most alarming verdict
  // available (the mistake `stallCensus` had to be repaired for on 2026-07-31).
  let managedLaneTier: 'requirements' | 'lane_agents' | 'none' | null = null;
  // The stage's production is delivered — see `classifyResolvedAutoRun.stageDischarged`.
  let stageDischarged = false;
  let stageOutstandingRoleKeys: string[] = [];
  if (board.lifecycleManaged && !isReviewLane(status)) {
    const resolved = await resolveManagedProducer(db, {
      tenantId: args.tenantId,
      projectId: args.projectId,
      taskId: args.taskId,
      swimlaneId: lane.id,
      stageKey: status,
      task: { taskType: taskRow?.taskType ?? null, actionType: taskRow?.actionType ?? null },
      // Serves the roster load from the read-through cache — this runs on every lane
      // entry and inside the sweep, where an uncached roster read would be an N+1.
      ...(args.env ? { env: args.env } : {}),
    }).catch(() => null);
    if (resolved?.producer) {
      managedRole = {
        roleKey: resolved.producer.roleKey,
        agentRef: resolved.producer.agentRef,
        source: resolved.producer.source,
        authorizedRoleKeys: resolved.authority.roleKeys,
      };
    } else if (resolved?.stageDischarged) {
      // A COMPLETED PRODUCER SLOT STAYS CLOSED: nothing to dispatch, and nothing to
      // staff either — the stage waits on the verdict(s) its slots still owe.
      stageDischarged = true;
      stageOutstandingRoleKeys = resolved.outstandingRoleKeys;
    } else {
      // No producer bound. Keep the authority decision instead of dropping it — these
      // are the roles that must be staffed for this stage to ever dispatch, and they are
      // the only actionable fact in a `managed_no_role` verdict.
      unfilledRoleKeys = resolved?.authority.roleKeys ?? [];
      managedLaneTier = resolved?.authority.tier ?? null;
    }
  }

  if (board.lifecycleManaged) {
    // The ONLY dispatch a managed board authorizes is the role-attributed one above, so
    // the candidate set is exactly that agent — never an arbitrary lane-staffed agent the
    // guard would refuse. The staffed entry is preferred when it exists so the lane's
    // capability requirement and pinned model still apply.
    const staffedEntry = managedRole ? laneAgents.find((a) => a.agentRef === managedRole.agentRef) : undefined;
    const managedAgents: LaneAgentLike[] = managedRole
      ? [staffedEntry ?? { agentRef: managedRole.agentRef, model: null, requiredCapabilities: [] }]
      : [];
    return finishEvaluation({
      db, runtimeService, args, status, assignedAgentRef, gate, staffedAgentRefs,
      agents: managedAgents, managedNoRole: !managedRole && !stageDischarged,
      managedLaneUnconfigured: !managedRole && !stageDischarged && managedLaneTier === 'none',
      stageDischarged, stageOutstandingRoleKeys,
      lifecycleManaged: true, managedRole, unfilledRoleKeys, execMemo: args.execMemo,
    });
  }

  let ownerFallbackRef: string | null = assignedAgentRef;
  if (isReviewLane(status)) {
    // NO SELF-REVIEW. On a review lane the owner is (almost always) the agent that
    // produced the work, so falling back to it would have the author grade its own
    // homework — and record a sign-off for it. A reviewer must be explicitly staffed
    // on the lane, named by a requirement row, or resolved from the manifest; when
    // none exists this correctly surfaces `no_agent`, which is an actionable
    // "staff a reviewer" rather than a silent rubber-stamp.
    //
    // This is the guardrail that makes the auto-gated `in_review` lane (0369) safe:
    // the gate opening lets a REVIEWER run, never the author again.
    ownerFallbackRef = null;
  } else if (assignedAgentRef && producerRoleKey) {
    if (!(await isAgentRefRoleCapable(db, args.tenantId, assignedAgentRef, producerRoleKey, args.projectId, args.env))) {
      ownerFallbackRef = null;
    }
  }

  return finishEvaluation({
    db, runtimeService, args, status, assignedAgentRef, gate, staffedAgentRefs,
    agents: withOwnerAgentFallback(qualifiedLaneAgents, { agentRef: ownerFallbackRef }),
    managedNoRole: false, managedLaneUnconfigured: false,
    lifecycleManaged: false, managedRole: null, unfilledRoleKeys: [], execMemo: args.execMemo,
  });
}

/**
 * The tail every resolved-lane verdict shares: the autonomy decision, the Run-now
 * candidate, the live run, the breaker/cooldown backpressure and the workspace token
 * gate.
 *
 * Extracted when the managed path gained its own candidate resolution. Duplicating it
 * would have been the same class of bug this whole change fixes — two paths deriving the
 * same verdict independently — so the managed and unmanaged branches differ ONLY in how
 * they choose `agents`, and agree on everything after by construction.
 */
async function finishEvaluation(input: {
  db: Db;
  runtimeService: RuntimeService;
  args: {
    tenantId: number; projectId: number; taskId: number; originLaneKey?: string;
    tenantTokens?: TenantTokenVerdict; env?: Env; skipRequirementProbe?: boolean;
  };
  status: string;
  assignedAgentRef: string | null;
  gate: 'auto' | 'human';
  staffedAgentRefs: string[];
  agents: LaneAgentLike[];
  managedNoRole: boolean;
  /** See {@link classifyResolvedAutoRun} — the stage authorizes no role AT ALL. */
  managedLaneUnconfigured?: boolean;
  /** See {@link classifyResolvedAutoRun} — the stage's production is already delivered. */
  stageDischarged?: boolean;
  /** The roles a discharged stage still waits on — reported as `requirementGateRoles`. */
  stageOutstandingRoleKeys?: string[];
  lifecycleManaged: boolean;
  managedRole: ManagedRoleAttribution | null;
  unfilledRoleKeys: string[];
  /** Request-scoped execution-row memo shared with the dispatch that follows. */
  execMemo?: ExecutionReadMemo;
}): Promise<AutoRunEvaluation> {
  const { db, runtimeService, args, status, gate, agents } = input;

  const decision = decideLaneAutoRun(agents, gate, status);
  // The agent a manual Run-now would use: the same pick, but gate-blind (a human
  // click overrides a 'human' gate). decideLaneAutoRun(_, 'auto') never returns a
  // gate-block, so it surfaces the first capability-qualified candidate or none.
  const forced = decideLaneAutoRun(agents, 'auto', status);
  const candidate = forced.autoRun && forced.agentRef
    ? {
      agentRef: forced.agentRef,
      ...(forced.model ? { model: forced.model } : {}),
      // Run-now must land on the SAME backplane autonomy would have used, or a human
      // click quietly relocates the work off the machine the lane was staffed to.
      ...(forced.runtime ? { runtime: forced.runtime } : {}),
      ...(forced.target ? { target: forced.target } : {}),
    }
    : null;

  // Newest-first (findByTask orders createdAt DESC) — reused for the live-run check
  // AND the consecutive-failure streak that drives the run_cap_exhausted breaker.
  //
  // Read through the caller's memo when there is one, so the dispatch that follows
  // this evaluation reuses these exact rows rather than issuing the identical query
  // again (DISP-R1). Absent a memo this is the same single query it always was.
  const plainExecs = input.execMemo
    ? await input.execMemo.listByTask(args.taskId)
    : (await runtimeService.listByTask(args.taskId, { slim: true })).map((e) => e.toPlain());
  const liveExecution = findLiveExecution(plainExecs);

  // Breaker streak + re-run cooldown, from THIS one newest-first list (no second
  // query per ticket — the sweep evaluates hundreds) and through the SAME
  // {@link assessRerunBackoff} the dispatcher enforces, so triage always reports
  // precisely the condition that would refuse the dispatch.
  const { consecutiveFailures, cooldownRemainingMs } = assessRerunBackoff(plainExecs, Date.now());

  const classified = classifyResolvedAutoRun({
    gate,
    decisionAutoRun: decision.autoRun,
    hasCapabilityMismatch: !!decision.capabilityMismatches?.length,
    sameLaneReentry: !!args.originLaneKey && args.originLaneKey === status,
    hasLiveExecution: !!liveExecution,
    consecutiveFailures,
    cooldownRemainingMs,
    // Same list, so the ceiling is counted off exactly the rows the dispatcher counts.
    totalRuns: plainExecs.length,
    managedNoRole: input.managedNoRole,
    managedLaneUnconfigured: input.managedLaneUnconfigured ?? false,
    stageDischarged: input.stageDischarged ?? false,
  });

  // WORKSPACE TOKEN GATE — last, and only for a ticket that would otherwise run.
  //
  // This gate is real (the autonomous sweep refuses to dispatch anything for a
  // token-blocked tenant) but it used to live ONLY in the sweep, above the trigger.
  // A blocked tenant's tickets were skipped wholesale with no per-ticket telemetry,
  // so the ledger saw an unbroken silence and the live gate — blind to the condition
  // — kept answering `will_run` for a ticket that had not moved in eleven days. The
  // evaluator is the single source of truth for "why isn't this running", so the
  // condition belongs here, where the trigger, triage chip, Run-now and the lifecycle
  // report all read it from one place.
  //
  // Resolved LAZILY: only when every other gate is open. A ticket held by staffing, a
  // human gate or the breaker pays nothing, so evaluating a few hundred sweep
  // candidates costs at most one token lookup per ticket actually about to spend
  // money — and the sweep passes its own per-tenant verdict in, so in practice it
  // costs nothing there either.
  let tenantTokens: TenantTokenVerdict | null = null;
  let { reason, canRunNow } = classified;
  let requirementGateRoles: string[] = input.stageDischarged ? (input.stageOutstandingRoleKeys ?? []) : [];
  if (canRunNow) {
    tenantTokens = await resolveTenantTokenGate(db, args.tenantId, args.tenantTokens, args.env);
    if (tenantTokens && !tenantTokens.hasTokens) {
      reason = 'tenant_token_limit';
      canRunNow = false;
    }
  }

  // ── THE LANE REQUIREMENT GATE, MODELLED ─────────────────────────────────────
  //
  // `enforceLaneRequirements` used to run only AFTER this evaluator, inside the trigger,
  // so this function answered `will_run` for a ticket the trigger would then decline —
  // and every READ-ONLY consumer of the verdict (the board triage chip,
  // `/autorun-diagnostics`, the lifecycle gate snapshot, MCP `runNowCandidate`)
  // overstated what would happen. Measured on task 173: held in `in_review` awaiting a
  // `code-reviewer` sign-off for eleven days while the gate block read `canRunNow: yes`.
  //
  // The gate is now probed HERE, in dry-run — the same function, the same rows, the same
  // quorum and manifest rules, with every write and dispatch suppressed — so one verdict
  // is true for all callers instead of one true verdict and four optimistic ones.
  //
  // Cost: LAZY, exactly like the token gate above. Only a ticket that has cleared every
  // other gate pays for it, and `args.env` is required (the probe reads the manifest
  // through the read-through cache), so a caller without one degrades to today's answer.
  //
  // `skipRequirementProbe` is for the TRIGGER, which enforces the real gate microseconds
  // later: probing there would double the work and, worse, let a probe and the
  // authoritative enforcement disagree within one tick.
  if (canRunNow && args.env && !args.skipRequirementProbe) {
    const probe = await enforceLaneRequirements(
      args.env, db, runtimeService, new TicketAuditService(db),
      {
        tenantId: args.tenantId, projectId: args.projectId, taskId: args.taskId,
        status, submittedBy: 'auto-run-probe', dryRun: true,
      },
    ).catch(() => null);
    if (probe?.blocked) {
      reason = 'lane_requirement_gate';
      canRunNow = false;
      requirementGateRoles = probe.outstandingRoles ?? [
        ...probe.dispatchedReviewers, ...probe.dispatchedProducers,
      ];
    }
  }

  return {
    status,
    assignedAgentRef: input.assignedAgentRef,
    laneResolved: true,
    isTerminalLane: false,
    laneGate: gate,
    staffedAgentRefs: input.staffedAgentRefs,
    decision,
    candidate,
    liveExecution,
    canRunNow,
    reason,
    cooldownRemainingMs: reason === 'cooldown_active' ? cooldownRemainingMs : 0,
    consecutiveFailures,
    failureBreakerAt: MAX_CONSECUTIVE_AUTORUN_FAILURES,
    tenantTokens,
    lifecycleManaged: input.lifecycleManaged,
    managedRole: input.managedRole,
    unfilledRoleKeys: input.unfilledRoleKeys,
    requirementGateRoles,
  };
}

/**
 * The workspace token verdict for one tenant, reusing the caller's when it has one.
 *
 * Fails OPEN (returns null → "not consulted") on any error, matching the sweep's own
 * contract: a usage-scan blip must never freeze a tenant's board. Null therefore
 * never means "blocked" — only `hasTokens: false` does.
 */
export async function resolveTenantTokenGate(
  db: Db,
  tenantId: number,
  supplied: TenantTokenVerdict | undefined,
  env: Env | undefined,
): Promise<TenantTokenVerdict | null> {
  if (supplied) return supplied;
  try {
    const a = await getTenantTokenAvailability(db, tenantId, undefined, env);
    return {
      hasTokens: a.hasTokens,
      reason: a.reason,
      usageToday: a.usageToday,
      dailyLimit: a.dailyLimit,
      effectivePlan: a.effectivePlan,
    };
  } catch {
    return null;
  }
}
