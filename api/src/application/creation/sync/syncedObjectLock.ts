import type { Db } from '../../../infrastructure/database/connection';
import { rejected } from '../../sync/importers/importOutcomes';
import type { SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import { lockConflict, objectsHeldByOthers } from '../objectLocks';

/** Refuse a write to an object somebody else holds: its next `content`, or null for a delete. Null lets it proceed. */
export async function refuseHeldObject(
  db: Db,
  ctx: Pick<SyncImportContext, 'auth' | 'now'>,
  boardId: string,
  objectId: string,
  next: { content?: unknown } | null,
): Promise<BoundedImportOutcome | null> {
  const held = await objectsHeldByOthers(db, boardId, ctx.auth.userId, ctx.now, objectId);
  return lockConflict(held, next ? [{ id: objectId, content: next.content }] : []) ? rejected('canvas_object_locked') : null;
}
