/**
 * THE object lock rule: what a person holding a short lease on an object keeps others from doing.
 *
 * While the lease runs, nobody else may change that object's CONTENT or take it off the board; it can
 * still be moved. The board routes and the device sync importers both decide here.
 */

import { and, eq, gte } from 'drizzle-orm';
import { canonicalJson } from '@builderforce/local-first';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects } from '../../infrastructure/database/schema';

export interface ObjectLease {
  lockedBy: string | null;
  lockExpiresAt: Date | null;
}

export interface LockedObject extends ObjectLease {
  id: string;
  content: unknown;
}

/** Whether somebody other than `userId` holds a lease that has not run out. */
export function heldByAnother(lease: ObjectLease, userId: string, now: Date): boolean {
  return Boolean(lease.lockedBy && lease.lockedBy !== userId && lease.lockExpiresAt && lease.lockExpiresAt >= now);
}

/** The board's objects other people hold right now. */
export async function objectsHeldByOthers(db: Db, sessionId: string, userId: string, now: Date, objectId?: string): Promise<LockedObject[]> {
  const query = db
    .select({
      id: creationSessionObjects.id,
      content: creationSessionObjects.content,
      lockedBy: creationSessionObjects.lockedBy,
      lockExpiresAt: creationSessionObjects.lockExpiresAt,
    })
    .from(creationSessionObjects)
    .where(and(eq(creationSessionObjects.sessionId, sessionId), objectId
      ? eq(creationSessionObjects.id, objectId)
      : gte(creationSessionObjects.lockExpiresAt, now)));
  // A device edit holds the object's row until its transaction ends, even if no lease exists yet.
  const active = await (objectId ? query.for('update') : query);
  return active.filter((object) => heldByAnother(object, userId, now));
}

/** The first held object that `incoming` (what those objects would become) leaves out or gives other content, or null. */
export function lockConflict<T extends LockedObject>(held: readonly T[], incoming: ReadonlyArray<{ id: string; content?: unknown }>): T | null {
  return held.find((locked) => {
    const candidate = incoming.find((object) => object.id === locked.id);
    // Canonical, not textual: `jsonb` hands the stored content back in its own key order.
    return !candidate || canonicalJson(candidate.content ?? null) !== canonicalJson(locked.content ?? null);
  }) ?? null;
}
