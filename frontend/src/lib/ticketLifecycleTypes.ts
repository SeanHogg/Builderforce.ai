import type { PlanTier } from '@builderforce/spend-contract';

/** Why a ticket will / will not auto-run its assigned agent (board triage). */
export type AutoRunReason =
  | 'will_run'
  | 'no_board'
  | 'no_lane'
  | 'terminal_lane'
  | 'human_gate'
  | 'no_agent'
  /** LIFECYCLE-MANAGED board: every run must be attributed to a role the stage
   *  authorizes, and none resolves to an agent here. Distinct from `no_agent`
   *  because the fix is different — assigning an owner does nothing on a managed
   *  board, where the assignee is the Coordinator rather than an executor. */
  | 'managed_no_role'
  /** LIFECYCLE-MANAGED board: the stage authorizes NO role at all — no requirement
   *  declared and no agent staffed — so there is nothing to bind rather than nothing
   *  bound. The repair configures the lane; no amount of staffing reaches it (0386). */
  | 'lane_unconfigured'
  | 'capability_mismatch'
  /** A live (pending/submitted/running/paused) run exists on the ticket. */
  | 'already_running'
  /** The run that just finished already SERVED this lane, so the loop guard
   *  suppressed an immediate re-dispatch. Distinct from `already_running`: nothing
   *  is executing. The two shared one reason until a report claimed a live run
   *  directly above its own `liveExecution: (none)`. */
  | 'same_lane_reentry'
  | 'run_cap_exhausted'
  /** The TENANT is over its monthly cloud-run allowance. Unlike every other
   *  refusal this one does not clear by retrying, and a human "Run now" does not
   *  override it — it is an entitlement, not backpressure. */
  | 'cloud_run_limit'
  /** The WORKSPACE is out of token budget — this pauses EVERY ticket the tenant
   *  owns, so a ticket showing it is not individually stuck. */
  | 'tenant_token_limit'
  | 'cooldown_active'
  | 'not_executable'
  | 'pending_approval'
  /** A manager switched agent execution OFF for the workspace — nothing runs,
   *  "Run now" included, until it is re-enabled in Settings. */
  | 'execution_disabled'
  /** The lane owes a role sign-off, so its normal agent is suppressed. */
  | 'lane_requirement_gate';

/**
 * What a successful "Run now" started.
 *
 * `agentRef` is null and `managedOverride` true when a LIFECYCLE-MANAGED ticket was
 * dispatched on the operator's authority rather than a stage role — the stage had no
 * role bound to an agent, so nothing was pinned and the platform resolved its default.
 * A caller must not report that run as having satisfied the stage: it is deliberately
 * lifecycle-neutral and cannot advance the ticket on its own.
 */
export interface RunNowResult {
  ok: true;
  executionId: number;
  agentRef: string | null;
  managedOverride?: boolean;
}

export interface AutoRunDiagnostic {
  status: string;
  assignedAgentRef: string | null;
  laneResolved: boolean;
  isTerminalLane: boolean;
  laneGate: 'auto' | 'human' | null;
  staffedAgentRefs: string[];
  decision: {
    autoRun: boolean;
    agentRef?: string;
    model?: string;
    capabilityMismatches?: { agentRef: string; missing: string[] }[];
  };
  candidate: { agentRef: string; model?: string } | null;
  liveExecution: { id: number; status: string } | null;
  canRunNow: boolean;
  reason: AutoRunReason;
  /** Milliseconds still owed on the per-ticket re-run cooldown (0 unless the reason
   *  is `cooldown_active`) — lets triage say when the ticket resumes. */
  cooldownRemainingMs?: number;
  /** Trailing consecutive FAILED runs. Reported even when it did not decide the
   *  reason — a stall shown with a deep streak is a retry storm, not a quiet wait. */
  consecutiveFailures?: number;
  /** The server's breaker threshold, so the UI compares without duplicating it. */
  failureBreakerAt?: number;
}

// ── Ticket lifecycle / autonomy proof (GET /api/tasks/:id/lifecycle) ────────
// The audit read behind the Lifecycle panel. Every field mirrors the api's
// `ticketLifecycleLedger` wire shape — the ledger JOINs four collectors that were
// already writing, which is why it answers for tickets closed weeks ago too.
// PER-TICKET only; the fleet-wide funnel over the same ledger is
// `lib/autonomyApi.ts` (`GET /api/insights/autonomy`).

/** Which table a ledger row was READ FROM — the chain of custody for an audit. */
export type LifecycleEventSource =
  | 'activity_log'
  | 'task_status_transitions'
  | 'executions'
  | 'tool_audit_events';

export type LifecycleEventKind =
  | 'created'
  | 'lane_moved'
  | 'run_dispatched'
  | 'run_completed'
  | 'run_failed'
  | 'autorun_dispatched'
  | 'autorun_skipped'
  | 'autorun_error'
  | 'autorun_awaiting_approval'
  /** A manager decided the approval gate — who, under which role, and the run it resumed. */
  | 'autorun_approval_decided'
  /** A run's recorded execution evidence; `stage` says dispatch, checks, review or delivery. */
  | 'execution_evidence'
  /** A non-terminal RUN state that held the ticket still — an abandoned agent
   *  question timing out, a self-heal re-queue, a backplane crash, a queued run. */
  | 'run_lifecycle'
  | 'role_event';

/** Who drove one event. 'system' covers agents + automation (the `actor_kind` the
 *  lane-transition log records for every non-human write). */
export type LifecycleActorKind = 'human' | 'hire' | 'cloud_agent' | 'host_agent' | 'system' | 'unknown';

/** One ordered, provenance-tagged fact in a ticket's life. */
export interface LifecycleEvent {
  at: string;
  kind: LifecycleEventKind;
  actorKind: LifecycleActorKind;
  actorName: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  /** Backward lane move (a redo / another pass). */
  isBackward?: boolean | null;
  /** The auto-run gate that fired, for the `autorun_*` kinds. */
  reason?: AutoRunReason | null;
  executionId?: number | null;
  agentRef?: string | null;
  detail?: string | null;
  /** `executions.submitted_by` — WHICH dispatcher started this run
   *  (`system:lane-auto`, `system:coordinator`, `manager:signoff-request:…`, …). */
  dispatchedBy?: string | null;
  /** How long a `run_dispatched` waited between being created and actually starting,
   *  ms — present only when the wait was long enough to matter. A queued run holds
   *  the ticket's live-run guard, so this is the fact that explains a long stretch
   *  of `already_running` skips with nothing visibly happening. */
  queuedMs?: number | null;
  /** The stage an `execution_evidence` event proves. */
  stage?: 'dispatch' | 'checks' | 'review' | 'delivery' | null;
  source: LifecycleEventSource;
}

/** Failed runs collapsed by cause — the retry-storm rollup. */
export interface LifecycleFailureGroup {
  /** The error message with its volatile parts (ids, counters) stripped. */
  signature: string;
  /** One verbatim message, so collapsing never loses the exact text. */
  sample: string;
  runs: number;
  firstAt: string;
  lastAt: string;
  exampleExecutionIds: number[];
  dispatchers: string[];
  /** Median gap between consecutive failures — a tight regular interval across many
   *  runs is an automated retry loop, not a few unlucky attempts. */
  medianIntervalMs: number | null;
}

/** What one dispatcher did to this ticket — names the subsystem to go and stop. */
export interface LifecycleDispatcher {
  submittedBy: string;
  runs: number;
  completed: number;
  failed: number;
  firstAt: string;
  lastAt: string;
}

/** The LIVE gate evaluation: why it is not running right now, WITH the evidence. */
export interface LifecycleGateSnapshot {
  canRunNow: boolean;
  reason: AutoRunReason;
  reasonText: string;
  laneGate: 'auto' | 'human' | null;
  laneResolved: boolean;
  isTerminalLane: boolean;
  assignedAgentRef: string | null;
  staffedAgentRefs: string[];
  candidateAgentRef: string | null;
  liveExecution: { id: number; status: string } | null;
  capabilityMismatches: { agentRef: string; missing: string[] }[];
  consecutiveFailures: number;
  failureBreakerAt: number;
  cooldownRemainingMs: number;
  /** The WORKSPACE token verdict. Null means the evaluator never reached it (an
   *  earlier gate decided) — NOT that the workspace has budget. When it is present
   *  and exhausted, every ticket the tenant owns is paused, which is why a ticket can
   *  show an open lane gate and a qualified agent and still never dispatch. */
  tenantTokens: LifecycleTenantTokens | null;
  /** The board is lifecycle-managed, so a run must be role-attributed — which makes
   *  `staffedAgentRefs` / `assignedAgentRef` insufficient to answer "can this run". */
  lifecycleManaged: boolean;
  /** Roles this stage authorizes for this ticket. Empty on a managed board = nothing runs. */
  authorizedRoleKeys: string[];
  /** The role-attributed run that would go out, when one resolves. */
  // `roster` = resolved from the workspace roster (a project_role_assignments pin,
  // declared role_keys, builtin_kind, or a title/skill match) rather than from the lane's
  // own staffing. See api `managedLaneRoles.bindStaffedAgentsToRoles`.
  managedRole: { roleKey: string; agentRef: string; source: 'manifest' | 'lane_agent' | 'roster' } | null;
}

/** Workspace token budget as the lifecycle report needs it: blocked or not, which
 *  window blew, and the usage/limit pair that proves it. */
export interface LifecycleTenantTokens {
  hasTokens: boolean;
  reason: 'daily_exhausted' | 'monthly_exhausted' | null;
  usageToday: number;
  dailyLimit: number;
  usageMonth: number;
  monthlyLimit: number;
  effectivePlan: PlanTier;
}

/** How the ticket came into existence — `manager_card` is a grooming card that is
 *  never executable by design, so "it never ran" is intended, not a failure. */
export type TicketOrigin = 'human' | 'agent' | 'system' | 'manager_card' | 'unknown';

/** The verdict: did autonomy move this ticket, or did a person push every hop? */
export interface TicketAutonomyVerdict {
  origin: TicketOrigin;
  currentStatus: string;
  isTerminal: boolean;
  /** Lane moves written by an agent / automation. */
  autonomousHops: number;
  /** Lane moves a person made. */
  humanHops: number;
  /** Backward lane moves (redo). */
  backwardHops: number;
  runsDispatched: number;
  runsCompleted: number;
  runsFailed: number;
  hasLiveRun: boolean;
  reachedTerminal: boolean;
  /** Reached a terminal lane with ZERO human lane moves. */
  fullyAutonomous: boolean;
  progressedAutonomously: boolean;
  stalled: boolean;
  stallReason: AutoRunReason | null;
  /** The api's plain-English sentence for `stallReason` (fallback for locales /
   *  reasons the UI has no catalog entry for). */
  stallText: string | null;
  /** The most recent recorded auto-run refusal, before the live re-evaluation. */
  lastSkipReason?: AutoRunReason | null;
}

export interface TicketLifecycle {
  taskId: number;
  projectId: number;
  title: string;
  key: string;
  createdAt: string;
  events: LifecycleEvent[];
  verdict: TicketAutonomyVerdict;
  /** Failed runs collapsed by cause, dominant cause first. */
  failures: LifecycleFailureGroup[];
  /** Which subsystem dispatched the runs, busiest first. */
  dispatchers: LifecycleDispatcher[];
  /** The live gate evaluation (null when the server could not evaluate it). */
  gate: LifecycleGateSnapshot | null;
}
