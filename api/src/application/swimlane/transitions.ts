/**
 * Swimlane ticket lifecycle — PURE decision logic (no IO).
 *
 * A "ticket run" is the per-ticket state machine that sits ABOVE the workflow
 * engine. A board is an ordered list of swimlanes (stages); each stage runs a
 * workflow. The lifecycle below tracks where a single ticket is within that
 * pipeline and — critically — encodes the invariant that a FAILED stage NEVER
 * auto-advances the ticket. A failure always routes to `needs_attention` so a
 * human (or an explicit retry) decides what happens next.
 */

import {
  canTransitionRun,
  RUN_LIFECYCLE_TRANSITIONS,
  type RunLifecycle,
} from '../../domain/execution/runManifest';

/**
 * The ticket lifecycle, its transition table and guard are owned by the run
 * manifest (domain/execution/runManifest, AE-03). These are the swimlane-facing
 * names for the SAME objects — aliases, not copies.
 */
export type TicketLifecycle = RunLifecycle;
export const VALID_TICKET_TRANSITIONS = RUN_LIFECYCLE_TRANSITIONS;
export const canTransitionTicket = canTransitionRun;

/** Workflow engine statuses we map up into ticket lifecycle events. */
export type WorkflowStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

/** The lifecycle a workflow status implies once a stage reports back. */
export type TicketEvent = {
  /** The next lifecycle the ticket should land in. */
  next: TicketLifecycle;
  /** Why — used for the swimlane_transitions audit reason. */
  reason: 'autonomous' | 'gate_approved' | 'failed' | 'retry' | 'manual' | 'pending';
  /** Whether the ticket is permitted to auto-advance off the back of this event. */
  canAutoAdvance: boolean;
};

/**
 * Map a workflow status to the ticket lifecycle event it triggers.
 *
 * INVARIANT: workflow 'completed' yields a success event whose `next` is
 * 'stage_completed' (the caller then decides advance vs. gate vs. done);
 * workflow 'failed' yields 'needs_attention' with canAutoAdvance=false — UNLESS
 * the lane's `failure_policy='skip'` (see {@link shouldSkipFailedStage}), the one
 * path where a failed stage advances instead of parking for a human.
 */
export function mapWorkflowStatusToTicketEvent(workflowStatus: WorkflowStatus): TicketEvent {
  switch (workflowStatus) {
    case 'completed':
      return { next: 'stage_completed', reason: 'autonomous', canAutoAdvance: true };
    case 'failed':
      // NEVER auto-advance on failure.
      return { next: 'needs_attention', reason: 'failed', canAutoAdvance: false };
    case 'cancelled':
      return { next: 'cancelled', reason: 'manual', canAutoAdvance: false };
    case 'running':
      return { next: 'stage_running', reason: 'pending', canAutoAdvance: false };
    case 'pending':
    default:
      return { next: 'stage_running', reason: 'pending', canAutoAdvance: false };
  }
}

/**
 * Whether a FAILED stage should be SKIPPED (advance past the lane) instead of
 * parked at `needs_attention`, per the lane's `failure_policy`. Only `'skip'` on
 * a NON-terminal lane advances; `'needs_attention'` (default) and `'retry'`
 * (auto-retry not yet implemented — needs a per-run attempt counter, see Gap
 * Register) both park for a human. Pure — unit-tested. [1316]
 */
export function shouldSkipFailedStage(failurePolicy: string | null | undefined, isTerminal: boolean): boolean {
  return failurePolicy === 'skip' && !isTerminal;
}

/** Default cap on automatic `failure_policy='retry'` re-runs before a stage
 *  parks at needs_attention. */
export const MAX_AUTO_RETRIES = 2;

/**
 * Count how many times the given lane has already FAILED, from the run's
 * structured `stage_history` JSON (`{swimlaneId, status}[]`). Used to cap
 * auto-retry without any new state — the history is already persisted. Pure +
 * unit-tested; tolerates malformed/empty history (returns 0). [1316]
 */
export function countLaneFailures(stageHistory: string | null | undefined, swimlaneId: string | null): number {
  if (!stageHistory || !swimlaneId) return 0;
  try {
    const entries = JSON.parse(stageHistory) as Array<{ swimlaneId?: string | null; status?: string }>;
    return Array.isArray(entries)
      ? entries.filter((e) => e.swimlaneId === swimlaneId && e.status === 'failed').length
      : 0;
  } catch {
    return 0;
  }
}

/** What a successful stage should do: the lifecycle + any action side-effect. */
export interface StageActionPlan {
  /** Where the ticket lands: advancing | awaiting_gate | done. */
  lifecycle: TicketLifecycle;
  /** For 'move_ticket': the destination lane key (instead of the next lane). */
  moveToLaneKey?: string | null;
  /** For 'run_workflow': the workflow definition id to instantiate as a side-effect. */
  runWorkflowId?: string | null;
}

/**
 * Resolve what a SUCCESSFUL stage should do, given the lane config. Autonomy is
 * now IMPLICIT — there is no board-level toggle: a successful stage advances
 * unless its lane gate is 'human' (then it waits for approval). The lane's
 * action decides WHERE it advances.
 *
 * - human gate         → 'awaiting_gate' (gate wins over any action)
 * - action do_nothing  → 'stage_completed' (ticket rests in its lane, no advance)
 * - terminal lane      → 'done'
 * - action move_ticket → 'advancing' to actionTarget (a lane key)
 * - action run_workflow→ 'advancing' to the next lane, plus run actionTarget
 * - else / 'advance'   → 'advancing' to the next lane (legacy default)
 */
export function resolveStageAction(opts: {
  isTerminalLane: boolean;
  gate: string;                  // 'auto' | 'human'
  actionType: string | null;     // null|'advance' | 'move_ticket' | 'run_workflow' | 'do_nothing'
  actionTarget: string | null;
}): StageActionPlan {
  // A human gate pauses everything — no action fires until approval.
  if (opts.gate === 'human') return { lifecycle: 'awaiting_gate' };
  // do_nothing: the stage finishes but the ticket simply stays put — no advance,
  // no move, no workflow, and not auto-marked done even on a terminal lane.
  if (opts.actionType === 'do_nothing') return { lifecycle: 'stage_completed' };
  // move_ticket redirects where the ticket lands (overrides terminal/next-lane).
  if (opts.actionType === 'move_ticket') {
    return { lifecycle: 'advancing', moveToLaneKey: opts.actionTarget };
  }
  // run_workflow fires as a side-effect wherever the ticket lands (advance or done).
  const runWorkflowId = opts.actionType === 'run_workflow' ? opts.actionTarget : null;
  if (opts.isTerminalLane) return { lifecycle: 'done', runWorkflowId };
  return { lifecycle: 'advancing', runWorkflowId };
}
