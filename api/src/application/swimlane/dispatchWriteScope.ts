/**
 * Write-scoped tickets never run through the SwimlaneCoordinator (HOST-G015, round 7 M7).
 *
 * A write-scoped ticket (`tasks.write_paths`, stored by the insert that created it, e.g. a
 * server-conversion ticket) may run ONLY where the scope is enforced: the cloud run host
 * (`runtime/cloudAgent/runWritePaths.ts`). Every coordinator dispatch runs elsewhere — pushed
 * to an on-prem agent host over the relay, or claimed by a browser pull worker — and neither
 * enforces anything. So:
 *
 *   • lane entry sends such a ticket to the cloud dispatcher, never to a stage
 *     (`laneCoordinatorEntry.tryCoordinatorLaneEntry` answers `not_applicable`);
 *   • a dispatch that exists anyway (a stage started through the board API, or one
 *     created before the ticket was scoped) is refused at both doors by
 *     {@link writeScopeHostRefusal}: the relay push (`AgentHostStageDispatcher`) and the
 *     pull claim (`SwimlaneCoordinator.claimPullDispatch`).
 *
 * The predicate is the dispatcher's own (`runHostBinding.agentHostMayRun`), so the doors and
 * the cloud dispatcher cannot disagree about which runs a host may take.
 */
import type { Db } from '../../infrastructure/database/connection';
import { agentHostMayRun } from '../runtime/runHostBinding';
import { isWriteScopedTicket, taskIsWriteScoped } from '../runtime/cloudAgent/runWritePaths';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { DispatchLite } from './coordinatorStore';

/** Why a write-scoped ticket's dispatch is not handed to a host or a browser worker. */
export const WRITE_SCOPED_DISPATCH_REFUSAL =
  'This ticket may write only under a fixed folder, which only a cloud run enforces, so it is not run by an agent host or a browser worker. Run it in the cloud instead.';

/** Why a dispatch is refused when its ticket's scope could not be read: an unreadable scope never runs unscoped. */
export const UNREADABLE_WRITE_SCOPE_REFUSAL =
  'The ticket\'s write scope could not be read, so the dispatch is not handed to an agent host or a browser worker.';

/** The refusal for a dispatch, or null when a host may run it. */
export type DispatchHostRefusal = (d: Pick<DispatchLite, 'tenantId' | 'taskId'>) => Promise<string | null>;

/** Whether a ticket with this stored `tasks.write_paths` must skip the coordinator. */
export function mustSkipCoordinator(taskWritePaths: unknown): boolean {
  return !agentHostMayRun(isWriteScopedTicket(taskWritePaths));
}

/**
 * THE host-door guard for coordinator dispatches. Fails closed: a scope read that throws is
 * reported and refused, never treated as unscoped.
 */
export function writeScopeHostRefusal(db: Db): DispatchHostRefusal {
  return async (d) => {
    if (d.taskId == null) return null;
    try {
      return agentHostMayRun(await taskIsWriteScoped(db, d.tenantId, d.taskId)) ? null : WRITE_SCOPED_DISPATCH_REFUSAL;
    } catch (error) {
      reportCaughtError(error, {
        source: 'application/swimlane/dispatchWriteScope.ts',
        operation: 'writeScopeHostRefusal',
        context: { tenantId: d.tenantId, taskId: d.taskId },
      });
      return UNREADABLE_WRITE_SCOPE_REFUSAL;
    }
  };
}
