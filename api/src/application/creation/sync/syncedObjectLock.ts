import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import { creationSessionConnections } from '../../../infrastructure/database/schema';
import { rejected } from '../../sync/importers/importOutcomes';
import type { SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import type { GraphConnectionInput } from '../creationGraphWriter';
import { connectionLockConflict, heldByAnother, lockConflict, objectsHeldByOthers, type LockedObject } from '../objectLocks';
import { objectsOnBoard } from './canvasGraphReads';

/** The answer to a change somebody else's lease stands in the way of. It waits on the device and goes through once the lease is over. */
const LOCKED = 'canvas_object_locked';

/** Refuse a write to an object somebody else holds: its next `content`, or null for a delete. Null lets it proceed. */
export async function refuseHeldObject(
  db: Db,
  ctx: Pick<SyncImportContext, 'auth' | 'now'>,
  boardId: string,
  objectId: string,
  next: { content?: unknown } | null,
): Promise<BoundedImportOutcome | null> {
  const held = await objectsHeldByOthers(db, boardId, ctx.auth.userId, ctx.now, [objectId]);
  return lockConflict(held, next ? [{ id: objectId, content: next.content }] : []) ? rejected(LOCKED) : null;
}

/**
 * The board's objects at the ends of a connection, stored and `next` (null for a delete), and the refusal to add, change or remove it
 * while somebody else holds one of them. Null lets it proceed. What is stored is read only when somebody holds one.
 */
export async function lockConnectionEnds(
  db: Db,
  ctx: Pick<SyncImportContext, 'auth' | 'now'>,
  boardId: string,
  connectionId: string,
  next: GraphConnectionInput | null,
): Promise<{ ends: Pick<ReadonlyMap<string, LockedObject>, 'has'>; refusal: BoundedImportOutcome | null }> {
  const ends = await objectsOnBoard(db, boardId, next ? [next.sourceObjectId, next.targetObjectId] : [], connectionId);
  const held = [...ends.values()].filter((object) => heldByAnother(object, ctx.auth.userId, ctx.now));
  if (held.length === 0) return { ends, refusal: null };
  const stored = await db.select().from(creationSessionConnections)
    .where(and(eq(creationSessionConnections.sessionId, boardId), eq(creationSessionConnections.id, connectionId)));
  return { ends, refusal: connectionLockConflict(held, { stored, incoming: next ? [next] : [] }) ? rejected(LOCKED) : null };
}
