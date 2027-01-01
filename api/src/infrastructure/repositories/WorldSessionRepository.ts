/**
 * The World's ground in `creation_sessions.world_area` (1439). Queries only: what the rows mean is
 * `application/creation/worldSessions.ts`. This is the column's one writer of a place, so the rule that two active sessions of a
 * segment never share ground holds wherever it is asked.
 */
import { areasOverlap, isPlacedArea, readSessionArea } from '@builderforce/creation-canvas-contract';
import { and, asc, count, desc, eq, gte, isNotNull, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { RUN_KIND, RUN_SILENT_AFTER_MS } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { SESSION_OBJECT_KIND, boardsOfMember } from '../../application/creation/sessionMemberSql';
import type { AreaPlacementResult, WorldSessionStore } from '../../application/creation/worldSessions';
import { canvasEditSessionId, canvasEditWaits } from '../../application/approval/canvasEditRequests';
import { inTransaction, type Db } from '../database/connection';
import { approvals, creationSessions, objects, runs } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';

/** Sessions one World lists. */
export const WORLD_SESSIONS_MAX = 500;
/** Places of other people's sessions one World is told of. Past it a placement is still refused, just not foreseen. */
const TAKEN_MAX = 2_000;

/** An active session of the segment: the only kind that stands on its ground. */
const standsIn = (segmentId: string | null): SQL =>
  and(segmentId === null ? isNull(creationSessions.segmentId) : eq(creationSessions.segmentId, segmentId), eq(creationSessions.status, 'active'))!;

/** Whether an agent works in the surrounding session. A run that stopped reporting does not count, as everywhere else. */
const agentRunning = (now: Date): SQL<boolean> => sql<boolean>`EXISTS (
  SELECT 1 FROM ${objects} INNER JOIN ${runs} ON ${runs.objectId} = ${objects.id}
  WHERE ${objects.tenantId} = ${creationSessions.tenantId} AND ${objects.kind} = ${SESSION_OBJECT_KIND}
    AND ${objects.refId} = ${creationSessions.id}::text AND ${runs.tenantId} = ${creationSessions.tenantId}
    AND ${and(eq(runs.kind, RUN_KIND), eq(runs.status, 'running'), gte(runs.updatedAt, new Date(now.getTime() - RUN_SILENT_AFTER_MS)))})`;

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

    place({ tenantId, segmentId }, { sessionId, userId, area }) {
      return inTransaction<AreaPlacementResult>(db, async (tx) => {
        if (isPlacedArea(area)) {
          // One placement at a time per ground: the next one reads what this one wrote.
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`session-ground:${tenantId}:${segmentId ?? ''}`}, 0))`);
          const standing = await tx
            .select({ id: creationSessions.id, title: creationSessions.title, area: creationSessions.worldArea, mine: sql<boolean>`${boardsOfMember(userId).isMember}` })
            .from(creationSessions)
            .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), ne(creationSessions.id, sessionId), isNotNull(creationSessions.worldArea)));
          const inTheWay = standing.filter((other) => {
            const stands = readSessionArea(other.area);
            return isPlacedArea(stands) && areasOverlap(area, stands);
          });
          if (inTheWay.length > 0) {
            const named = inTheWay.find((other) => other.mine);
            return { kind: 'overlap', blocking: named ? { id: named.id, title: named.title } : null };
          }
        }
        const written = await tx.update(creationSessions).set({ worldArea: area })
          .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), eq(creationSessions.id, sessionId)))
          .returning({ id: creationSessions.id });
        return written.length > 0 ? { kind: 'placed' } : { kind: 'missing' };
      });
    },
  };
}
