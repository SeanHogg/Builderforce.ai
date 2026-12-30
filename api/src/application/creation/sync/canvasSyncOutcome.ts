/**
 * How a board edit's result becomes the importer's outcome — written once, so a board,
 * an object and an edge answer "applied / replayed / refused / failed" the same way.
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { PlanLimitError } from '../../../domain/tenant/planLimitError';
import { appliedExisting, appliedNew, rejected } from '../../sync/importers/importOutcomes';
import type { SyncEntityMappingRow, BoundedImportOutcome } from '../../sync/syncPorts';
import type { BoardEditResult } from '../boardEditWriter';
import { isCreationEventWriteConflict } from '../creationGraphWriter';

/**
 * - `mapping` null: a create. Applied and replayed both land the entity at version 1.
 * - `mapping` present: an update or delete. Applied bumps the version; a replayed event
 *   (its key is already on the board) changes nothing and is acknowledged as it stands.
 */
export function editOutcome(
  result: BoardEditResult,
  entity: { serverId: string; destinationKey: string; stored: unknown; mapping: SyncEntityMappingRow | null },
): BoundedImportOutcome {
  if (result.status === 'missing') return rejected('canvas_write_failed');
  if (result.status === 'refused') return rejected(result.code);
  if (entity.mapping === null) return appliedNew(entity.serverId, 1, entity.destinationKey, entity.stored);
  if (result.status === 'replayed') {
    // Where a record is held, it is the answer; a mapping without one gets its record now, at its own version.
    const { payload, serverId, serverVersion } = entity.mapping;
    return payload != null ? appliedExisting(entity.mapping, payload) : appliedNew(serverId, serverVersion, entity.destinationKey, entity.stored);
  }
  return appliedNew(entity.mapping.serverId, entity.mapping.serverVersion + 1, entity.destinationKey, entity.stored);
}

/**
 * A write that threw. Losing the revision / idempotency race to a route writer is expected
 * and is a HOLD (retried on the next round); anything else is reported and also a hold —
 * `canvas_write_failed` is not a permanent refusal, so a transient failure never dead-letters.
 * A plan limit (the storage cap) is a decision, not a failure: it answers its own code, also a hold,
 * so an upgrade or some freed space lets the same event through.
 */
export function canvasWriteFailure(error: unknown, source: string, operation: string): BoundedImportOutcome {
  if (error instanceof PlanLimitError) return rejected(error.code);
  if (!isCreationEventWriteConflict(error)) {
    reportCaughtError(error, { source: `application/creation/sync/${source}`, operation });
  }
  return rejected('canvas_write_failed');
}
