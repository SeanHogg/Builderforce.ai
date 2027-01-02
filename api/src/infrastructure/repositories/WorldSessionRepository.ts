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
import { placesFor, refusedGround } from './openGroundSql';
import { agentRunning, lockGround, standsIn, standsInTheWay } from './sessionGroundSql';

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

    async takenByOthers({ tenantId, segmentId }, userId) {
      const rows = await db.select({ area: creationSessions.worldArea }).from(creationSessions)
        .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), isNotNull(creationSessions.worldArea),
          sql`${creationSessions.worldArea} ->> 'off' IS NULL`, sql`NOT ${boardsOfMember(userId).isMember}`))
        .orderBy(asc(creationSessions.createdAt), asc(creationSessions.id))
        .limit(TAKEN_MAX);
      return rows.flatMap((row) => {
        const area = readSessionArea(row.area);
        return isPlacedArea(area) ? [{ x: area.x, y: area.y, w: area.w, h: area.h }] : [];
      });
    },

    place({ tenantId, segmentId }, { sessionId, userId, area, carried }) {
      const write = async (tx: Tx, worldArea: SessionArea | null): Promise<boolean> => (await tx.update(creationSessions).set({ worldArea })
        .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), eq(creationSessions.id, sessionId)))
        .returning({ id: creationSessions.id })).length > 0;
      return inTransaction<AreaPlacementResult>(db, async (tx) => {
        if (isPlacedArea(area) || carried) await lockGround(tx, { tenantId, segmentId });
        if (area && carried) {
          const open = await openToCarried(tx, { tenantId, segmentId }, sessionId, area);
          return open.kind !== 'open' ? open : await write(tx, open.area) ? { kind: 'placed', area: open.area } : { kind: 'missing' };
        }
        if (isPlacedArea(area)) {
          const why = await refusedGround(tx, { tenantId, segmentId }, area);
          if (why) return { kind: 'notOpen', why };
          const inTheWay = await standsInTheWay(tx, { tenantId, segmentId }, area, [sessionId], userId);
          if (inTheWay) return { kind: 'overlap', ...inTheWay };
        }
        return await write(tx, area) ? { kind: 'placed' } : { kind: 'missing' };
      });
    },
  };
}

/** Where an area that comes along with a draft may go (`AreaPlacement.carried`). Ask with the ground locked. */
async function openToCarried(
  tx: Tx, ground: WorldGround, sessionId: string, area: SessionArea,
): Promise<AreaPlacementResult | { kind: 'open'; area: SessionArea }> {
  const [session] = await tx.select({ area: creationSessions.worldArea }).from(creationSessions)
    .where(scopedToTenant(creationSessions, ground.tenantId, standsIn(ground.segmentId), eq(creationSessions.id, sessionId))).limit(1);
  if (!session) return { kind: 'missing' };
  const has = readSessionArea(session.area);
  if (has) return { kind: 'placed', area: has };
  const [open] = await placesFor(tx, ground, [area], [sessionId]);
  return open ? { kind: 'open', area: open } : { kind: 'full' };
}
