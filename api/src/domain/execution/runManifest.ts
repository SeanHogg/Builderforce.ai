/**
 * RunManifest — the ONE canonical description of a ticket run (`ticket_runs` row)
 * and the lifecycle transition table that guards it (AE-03).
 *
 * The entity guards its own transitions: every lifecycle change the
 * SwimlaneCoordinator persists is first walked through {@link RunManifest.transition},
 * which throws {@link InvalidTicketTransitionError} on the first edge the table does
 * not allow. Pure — no IO — so the table and the guard are exhaustively testable.
 *
 * INVARIANT the table encodes: a FAILED stage never auto-advances; it routes to
 * `needs_attention` so a human (or an explicit retry) decides what happens next.
 * Terminal states (`done`, `cancelled`) have no outgoing edges.
 */

/** The full ticket-run lifecycle. */
export type RunLifecycle =
  | 'queued'             // created, not yet started into a lane
  | 'awaiting_gate'      // stage done but a human gate must approve before advancing
  | 'awaiting_workflow'  // stage done + its run_workflow action fired — parked until that workflow settles
  | 'stage_running'      // a stage workflow is currently executing
  | 'stage_completed'    // a stage workflow finished successfully (terminal-lane case)
  | 'advancing'          // moving to the next lane after a successful stage
  | 'needs_attention'    // a stage failed (or a non-recoverable error) — no silent advance
  | 'done'               // reached a terminal lane successfully
  | 'cancelled';         // explicitly cancelled

/**
 * Allowed lifecycle transitions. A transition NOT present here is illegal.
 */
export const RUN_LIFECYCLE_TRANSITIONS: Readonly<Record<RunLifecycle, readonly RunLifecycle[]>> = {
  queued:            ['stage_running', 'cancelled'],
  stage_running:     ['stage_completed', 'awaiting_gate', 'advancing', 'needs_attention', 'cancelled'],
  // After a successful stage we either advance (autonomous), wait for a gate,
  // park on a run_workflow side-effect, or — when the stage was the terminal
  // lane — mark the whole ticket done.
  stage_completed:   ['advancing', 'awaiting_gate', 'awaiting_workflow', 'done', 'cancelled'],
  awaiting_gate:     ['advancing', 'needs_attention', 'cancelled'],
  // Parked on a run_workflow action: when that workflow settles the ticket either
  // advances (success), is done (terminal lane), or parks for a human (failure or
  // the park-age timeout).
  awaiting_workflow: ['advancing', 'done', 'needs_attention', 'cancelled'],
  advancing:         ['stage_running', 'done', 'cancelled'],
  // Recovery: a retry re-runs the stage; a manual decision may still advance it.
  needs_attention:   ['stage_running', 'advancing', 'cancelled'],
  done:              [],
  cancelled:         [],
};

/** Every lifecycle state, in table order. */
export const RUN_LIFECYCLES = Object.keys(RUN_LIFECYCLE_TRANSITIONS) as readonly RunLifecycle[];

/** True iff a run may move from `from` to `to`. Unknown states have no edges. */
export function canTransitionRun(from: RunLifecycle, to: RunLifecycle): boolean {
  const allowed = Object.prototype.hasOwnProperty.call(RUN_LIFECYCLE_TRANSITIONS, from)
    ? RUN_LIFECYCLE_TRANSITIONS[from]
    : undefined;
  return allowed?.includes(to) ?? false;
}

export class InvalidTicketTransitionError extends Error {
  constructor(
    public readonly from: RunLifecycle,
    public readonly to: RunLifecycle,
  ) {
    super(`Illegal ticket transition: ${from} -> ${to}.`);
    this.name = 'InvalidTicketTransitionError';
  }
}

/** The persisted shape of a run manifest (`ticket_runs` columns the engine reads). */
export interface RunManifestProps {
  id: string;
  tenantId: number;
  boardId: string;
  taskId: number;
  currentSwimlaneId: string | null;
  /** Stored as text; {@link RunManifest.transition} rejects anything outside {@link RunLifecycle}. */
  lifecycle: string;
  currentWorkflowId: string | null;
  /** When lifecycle='awaiting_workflow': the spawned run_workflow id being awaited. */
  awaitingWorkflowId: string | null;
  stageHistory: string | null;
  error: string | null;
}

/** Immutable run manifest. Transitions return a new manifest; illegal ones throw. */
export class RunManifest {
  private constructor(private readonly props: RunManifestProps) {}

  static of(props: RunManifestProps): RunManifest {
    return new RunManifest(props);
  }

  get lifecycle(): RunLifecycle { return this.props.lifecycle as RunLifecycle; }
  toProps(): RunManifestProps { return { ...this.props }; }

  /**
   * Walk `path` edge by edge from the current lifecycle, throwing on the first
   * illegal edge. Returns the manifest at the last state of the path.
   */
  transition(...path: RunLifecycle[]): RunManifest {
    let from = this.lifecycle;
    for (const to of path) {
      if (!canTransitionRun(from, to)) throw new InvalidTicketTransitionError(from, to);
      from = to;
    }
    return new RunManifest({ ...this.props, lifecycle: from });
  }
}
