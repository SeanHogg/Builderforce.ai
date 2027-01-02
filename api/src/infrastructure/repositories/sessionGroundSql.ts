/**
 * What every writer of sessions on the World's ground asks of the rows: which sessions stand on it, whether an agent works in one,
 * and what stands in the way of a place. Shared by `WorldSessionRepository.ts`, `SessionMergeRepository.ts` and
 * `SessionRemovalRepository.ts`, so a place that one of them refuses is never written by another.
 */
import { areasOverlap, isPlacedArea, readSessionArea, type SessionAreaRect } from '@builderforce/creation-canvas-contract';
import { and, eq, gte, isNotNull, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { RUN_KIND, RUN_SILENT_AFTER_MS } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { SESSION_OBJECT_KIND, boardsOfMember } from '../../application/creation/sessionMemberSql';
import type { WorldGround } from '../../application/creation/worldSessions';
import type { Tx } from '../database/connection';
import { creationSessions, objects, runs } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';

/** An active session of the segment: the only kind that stands on its ground. */
export const standsIn = (segmentId: string | null): SQL =>
  and(segmentId === null ? isNull(creationSessions.segmentId) : eq(creationSessions.segmentId, segmentId), eq(creationSessions.status, 'active'))!;

/** Whether an agent works in the surrounding session. A run that stopped reporting does not count, as everywhere else. */
export const agentRunning = (now: Date): SQL<boolean> => sql<boolean>`EXISTS (
  SELECT 1 FROM ${objects} INNER JOIN ${runs} ON ${runs.objectId} = ${objects.id}
  WHERE ${objects.tenantId} = ${creationSessions.tenantId} AND ${objects.kind} = ${SESSION_OBJECT_KIND}
    AND ${objects.refId} = ${creationSessions.id}::text AND ${runs.tenantId} = ${creationSessions.tenantId}
    AND ${and(eq(runs.kind, RUN_KIND), eq(runs.status, 'running'), gte(runs.updatedAt, new Date(now.getTime() - RUN_SILENT_AFTER_MS)))})`;

/** One change of places at a time per ground: the next one reads what this one wrote. Held until the transaction ends. */
export async function lockGround(tx: Tx, { tenantId, segmentId }: WorldGround): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`session-ground:${tenantId}:${segmentId ?? ''}`}, 0))`);
}

/** The areas people gave the ground's sessions, the ones in `except` left out. */
export async function placedAreas(tx: Tx, { tenantId, segmentId }: WorldGround, except: readonly string[] = []): Promise<SessionAreaRect[]> {
  const others = except.length > 0 ? [notInArray(creationSessions.id, [...except])] : [];
  const rows = await tx.select({ area: creationSessions.worldArea }).from(creationSessions)
    .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), isNotNull(creationSessions.worldArea), ...others));
  return rows.flatMap((row) => {
    const area = readSessionArea(row.area);
    return isPlacedArea(area) ? [area] : [];
  });
}

export interface SessionInTheWay { id: string; title: string }

/**
 * Whether a session stands on any of `area`, the ones in `except` left out. Null: none does. `blocking` names one only when the
 * person is in it. Ask with the ground locked.
 */
export async function standsInTheWay(
  tx: Tx, { tenantId, segmentId }: WorldGround, area: SessionAreaRect, except: readonly string[], userId: string,
): Promise<{ blocking: SessionInTheWay | null } | null> {
  const standing = await tx
    .select({ id: creationSessions.id, title: creationSessions.title, area: creationSessions.worldArea, mine: sql<boolean>`${boardsOfMember(userId).isMember}` })
    .from(creationSessions)
    .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), notInArray(creationSessions.id, [...except]), isNotNull(creationSessions.worldArea)));
  const inTheWay = standing.filter((other) => {
    const stands = readSessionArea(other.area);
    return isPlacedArea(stands) && areasOverlap(area, stands);
  });
  if (inTheWay.length === 0) return null;
  const named = inTheWay.find((other) => other.mine);
  return { blocking: named ? { id: named.id, title: named.title } : null };
}
