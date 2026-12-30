/**
 * taskLandedInLane — the writer-facing funnel onto the lane trigger ({@link routeLaneEntry}).
 *
 * A writer that creates or moves a ticket often knows only `taskId` (board-sync knows the project but not
 * the resolved lane; a finding router knows neither), so this resolves the missing `projectId` / `status`
 * from the row in ONE query and then fires the trigger. It never throws and never needs the caller to build
 * a RuntimeService.
 *
 * Before this funnel existed, four writers landed tasks in lanes with a raw insert / `createTask` and never
 * fired the trigger — a Jira/Linear ticket synced into a staffed auto-gated lane, a QA finding's fix ticket,
 * an architecture-analysis ticket and a quality "fix with agent" ticket were all rescued only by the
 * ≤5-minute cron sweep (autonomousExecutionSweep), if at all.
 *
 * Its own module because it builds the RuntimeService, and that composition root is wired TO the trigger.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { tasks } from '../../infrastructure/database/schema';
import { buildRuntimeService } from '../../buildRuntimeService';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { RuntimeService } from '../runtime/RuntimeService';
import { mutationCanTriggerLaneEntry } from './laneEntryChange';
import { routeLaneEntry, type LaneEntryChange } from './laneEntryTrigger';

/** What a writer knows when it lands a ticket in a lane. `projectId` / `status` are
 *  optional: whatever is missing is resolved from the task row in one query. */
export interface LaneEntrySignal {
  tenantId: number;
  taskId: number;
  /** The ticket's project, when the writer already has it (skips a lookup). */
  projectId?: number | null;
  /** The lane the ticket now sits in, when the writer already has it. */
  status?: string | null;
  /** Attribution for the dispatched run (e.g. 'system:board-sync'). */
  submittedBy: string;
  /** The lane the ticket came FROM, for the same-lane re-entry loop guard. */
  originLaneKey?: string;
  /** Reuse the caller's RuntimeService instead of building one. */
  runtimeService?: RuntimeService;
  /** The mutation that landed it, when it was an UPDATE (see {@link routeLaneEntry}). */
  change?: LaneEntryChange;
}

/**
 * THE funnel: fire the canonical lane trigger for a ticket that a writer just
 * landed in a lane. Resolves any missing `projectId` / `status` from the row,
 * builds a RuntimeService if the caller has none, and never throws (a telemetry
 * or dispatch failure must never fail the write that produced the ticket).
 *
 * Callers: board-sync inbound (`boardsync/drizzleStore.upsertTask`), the QA finding
 * router, the repo-analysis run route and the quality "fix with agent" route.
 * The trigger itself is idempotent (it dedupes on a live execution), so calling it
 * after a writer has already started its own run is a safe no-op — the evaluation
 * returns `already_running`.
 */
export async function onTaskLandedInLane(env: Env, db: Db, signal: LaneEntrySignal): Promise<boolean> {
  try {
    // Before the row lookup below: a write that cannot change the outcome costs nothing.
    if (signal.change && !mutationCanTriggerLaneEntry(signal.change.before, signal.change.after)) return false;
    let projectId = signal.projectId ?? null;
    let status = signal.status ?? null;
    if (projectId == null || status == null) {
      const [row] = await db
        .select({ projectId: tasks.projectId, status: tasks.status })
        .from(tasks)
        .where(eq(tasks.id, signal.taskId))
        .limit(1);
      if (!row) return false;
      projectId ??= row.projectId;
      status ??= row.status;
    }
    if (projectId == null || !status) return false;

    const runtimeService = signal.runtimeService ?? buildRuntimeService(env, db);
    return await routeLaneEntry(env, db, runtimeService, {
      tenantId:  signal.tenantId,
      projectId,
      taskId:    signal.taskId,
      status,
      submittedBy: signal.submittedBy,
      ...(signal.originLaneKey ? { originLaneKey: signal.originLaneKey } : {}),
    });
  } catch (err) {
    // The trigger instruments its OWN throws; this catch only covers the resolution
    // step above, which must never break the writer that produced the ticket.
    reportCaughtError(err, { source: "application/swimlane/taskLandedInLane.ts", operation: "onTaskLandedInLane", context: { logMessage: `[lane-entry] resolve failed for task ${signal.taskId}`, details: err } });
    return false;
  }
}
