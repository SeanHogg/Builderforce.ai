/**
 * THE cap on a board's history: after a write, the unnamed snapshots beyond the plan's `maxCreationSessionHistory` are removed.
 *
 * Every writer of a later revision trims: `commitBoardGraph` (the canvas, agents, minutes, the public API), the device sync's
 * snapshot (`boardSnapshotScheduler`, wired in `syncStoresFor`), the server's own writes (`boardWrittenDirectly`), and the two routes that add to a board in a batch of their own.
 * A board's first snapshot needs none.
 *
 * It runs after the write has committed, so a failure is reported and never turns a saved board into an error; the next write
 * trims again.
 */
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { creationSessionSnapshots } from '../../infrastructure/database/schema';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { resolveTenantPlanLimits } from '../tenant/tenantPlanSnapshot';
import { REMOVED_ROOM_SNAPSHOTS } from './storedRoomGuard';

export async function pruneBoardHistory(db: Db, env: Env | undefined, board: { tenantId: number; sessionId: string }): Promise<void> {
  const { tenantId, sessionId } = board;
  try {
    const { maxCreationSessionHistory: limit } = await resolveTenantPlanLimits(env, tenantId, db);
    // Unlimited (-1), or no number at all: an offset that is not one is left out of the query, which would trim every snapshot.
    if (!Number.isFinite(limit) || limit < 0) return;
    const ofBoard = eq(creationSessionSnapshots.sessionId, sessionId);
    // The newest one over the cap, by the primary key: only the rows at or below it are looked at. A removed room is still
    // searched for in the newest snapshots, so those stay whatever the plan says.
    const newestOver = db
      .select({ revision: creationSessionSnapshots.revision })
      .from(creationSessionSnapshots)
      .where(ofBoard)
      .orderBy(desc(creationSessionSnapshots.revision))
      .limit(1)
      .offset(Math.max(limit, REMOVED_ROOM_SNAPSHOTS));
    await db.delete(creationSessionSnapshots)
      .where(and(ofBoard, isNull(creationSessionSnapshots.label), sql`${creationSessionSnapshots.revision} <= (${newestOver})`));
  } catch (error) {
    reportCaughtError(error, { source: 'application/creation/boardHistoryCap.ts', operation: 'pruneBoardHistory', context: { tenantId, sessionId } });
  }
}
