/**
 * The World's ground in `creation_sessions.world_area` (1439). Queries only: what the rows mean is
 * `application/creation/worldSessions.ts`. Whoever writes a place asks `sessionGroundSql.ts` and `openGroundSql.ts` what stands in its
 * way, with the ground locked, so a session never shares ground with another one or with what always stands there.
 */
import { isPlacedArea, readSessionArea, type SessionArea } from '@builderforce/creation-canvas-contract';
import { asc, count, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { boardsOfMember } from '../../application/creation/sessionMemberSql';
import type { AreaPlacementResult, WorldGround, WorldSessionStore } from '../../application/creation/worldSessions';
import { canvasEditSessionId, canvasEditWaits } from '../../application/approval/canvasEditRequests';
import { inTransaction, type Db, type Tx } from '../database/connection';
import { approvals, creationSessions } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { groundInTheWay, placesFor, shownAreas } from './openGroundSql';
import { agentRunning, lockGround, standsIn } from './sessionGroundSql';

/** Sessions one World lists. */
export const WORLD_SESSIONS_MAX = 500;
/** Places of other people's sessions one World is told of. Past it a placement is still refused, just not foreseen. */
const TAKEN_MAX = 2_000;

export function createWorldSessionStore(db: Db): WorldSessionStore {
  /** The agents' changes that wait for a person, counted by session in one pass. */
  const waitingBySession = (tenantId: number, now: Date) => db
    .select({ sessionId: canvasEditSessionId.as('waiting_session_id'), requests: count().as('waiting_requests') })
    .from(approvals)
    .where(scopedToTenant(approvals, tenantId, canvasEditWaits(now)))
    .groupBy(sql`1`)
    .as('waiting');

  return {
    async sessionsOf({ tenantId, segmentId }, userId, now) {
      const mine = boardsOfMember(userId);
      const waiting = waitingBySession(tenantId, now);
      const newestFirst = await db.select({
        id: creationSessions.id,
        title: creationSessions.title,
        createdAt: creationSessions.createdAt,
        worldArea: creationSessions.worldArea,
        preview: creationSessions.preview,
        revision: creationSessions.canvasRevision,
        role: mine.role,
        needsYou: sql<number>`coalesce(${waiting.requests}, 0)::int`,
        running: agentRunning(now),
      }).from(creationSessions)
        .leftJoin(waiting, sql`${waiting.sessionId} = ${creationSessions.id}::text`)
        .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), mine.isMember))
        .orderBy(desc(creationSessions.createdAt), desc(creationSessions.id))
        .limit(WORLD_SESSIONS_MAX);
      // Past the limit it is the oldest that are left out; the ground is laid oldest first.
      return newestFirst.reverse();
    },

    async takenByOthers(ground, userId) {
      const { tenantId, segmentId } = ground;
      const rows = await db.select({ id: creationSessions.id, area: creationSessions.worldArea }).from(creationSessions)
        .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), isNotNull(creationSessions.worldArea),
          sql`${creationSessions.worldArea} ->> 'off' IS NULL`, sql`NOT ${boardsOfMember(userId).isMember}`))
        .orderBy(asc(creationSessions.createdAt), asc(creationSessions.id))
        .limit(TAKEN_MAX);
      const stored = rows.flatMap((row) => {
        const area = readSessionArea(row.area);
        return isPlacedArea(area) ? [{ id: row.id, area }] : [];
      });
      return (await shownAreas(db, ground, stored)).map(({ x, y, w, h }) => ({ x, y, w, h }));
    },

    place({ tenantId, segmentId }, { sessionId, userId, area, carried }) {
      const ground: WorldGround = { tenantId, segmentId };
      const it = scopedToTenant(creationSessions, tenantId, standsIn(segmentId), eq(creationSessions.id, sessionId));
      return inTransaction<AreaPlacementResult>(db, async (tx) => {
        const [session] = await tx.select({ area: creationSessions.worldArea }).from(creationSessions).where(it).limit(1).for('update');
        if (!session) return { kind: 'missing' };
        if (isPlacedArea(area) || carried) await lockGround(tx, ground);
        const write = (worldArea: SessionArea | null) => tx.update(creationSessions).set({ worldArea }).where(it);
        if (area && carried) {
          const open = await openToCarried(tx, ground, { id: sessionId, has: readSessionArea(session.area) }, area);
          if (open.kind !== 'open') return open;
          await write(open.area);
          return { kind: 'placed', area: open.area };
        }
        if (isPlacedArea(area)) {
          const inTheWay = await groundInTheWay(tx, ground, area, [sessionId], userId);
          if (inTheWay) return inTheWay;
        }
        await write(area);
        return { kind: 'placed' };
      });
    },
  };
}

/** Where an area that comes along with a draft may go (`AreaPlacement.carried`). Ask with the session and the ground locked. */
async function openToCarried(
  tx: Tx, ground: WorldGround, { id, has }: { id: string; has: SessionArea | null }, area: SessionArea,
): Promise<AreaPlacementResult | { kind: 'open'; area: SessionArea }> {
  if (has) return { kind: 'placed', area: has };
  const [open] = await placesFor(tx, ground, [area], [id]);
  return open ? { kind: 'open', area: open } : { kind: 'full' };
}
