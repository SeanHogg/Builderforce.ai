import { isLocalId, parseEntityRef, parseSyncId, type LocalId, type SyncId } from '@builderforce/local-first';
import { resultObject } from '@builderforce/agent-tools/run-guards';

/** The ids a tool result names for the entity it created or returned. */
export interface ResultEntityIds {
  readonly localId: LocalId | null;
  readonly syncId: SyncId | null;
}

/**
 * THE reader of an entity id off a tool result (docs/specs/platform.md, Typed entity ids §5). Nothing
 * else reads `id` / `taskId` / `syncId` off a result.
 *
 * - `syncId`: the result's `syncId`, else `taskId` (`builtin_tickets_from_delta` answers
 *   `{ deltaId, taskId }` — reading only `id` minted 17 duplicates in chat #61651), else a
 *   numeric `id` (a number or its decimal text).
 * - `localId`: the result's `localId`, else a UUID `id`.
 *
 * Results may be JSON text or objects; an id never comes from a guess at a string's shape
 * beyond `parseSyncId` / `isLocalId`.
 */
export function entityIdsOf(result: unknown): ResultEntityIds {
  const record = resultObject(result);
  if (!record) return { localId: null, syncId: null };
  const idRef = parseEntityRef(record.id);
  const syncId = parseSyncId(record.syncId)
    ?? parseSyncId(record.taskId)
    ?? (idRef && 'sync' in idRef ? idRef.sync : null);
  const localId = isLocalId(record.localId)
    ? record.localId
    : idRef && 'local' in idRef ? idRef.local : null;
  return { localId, syncId };
}
