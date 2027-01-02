/**
 * What every writer of sessions on the World's ground asks of the rows: which sessions stand on it, whether an agent works in one,
 * and where each of them is shown. Shared by everybody who writes a place or moves a town (`openGroundSql.ts`,
 * `WorldLayoutRepository.ts`), so a place that one of them refuses is never written by another.
 */
import {
  ISLAND, isPlacedArea, readSessionArea, standPlaced, type FixedSite, type PlacedOnGround, type PlacedSessionArea,
} from '@builderforce/creation-canvas-contract';
import { and, eq, gte, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { RUN_KIND, RUN_SILENT_AFTER_MS } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { SESSION_OBJECT_KIND, boardsOfMember } from '../../application/creation/sessionMemberSql';
import type { WorldGround } from '../../application/creation/worldSessions';
import type { Db, Tx } from '../database/connection';
import { creationSessions, objects, runs } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';

/** An active session of the segment: the only kind that stands on its ground. */
export const standsIn = (segmentId: string | null): SQL =>
  and(segmentId === null ? isNull(creationSessions.segmentId) : eq(creationSessions.segmentId, segmentId), eq(creationSessions.status, 'active'))!;

/**
 * Whether an agent works in the surrounding session. A run that stopped reporting does not count, as everywhere else.
 * It is an SQL inside an SQL on purpose: a select from one table writes the columns of a field without their table, and only the
 * outermost part of it. Here every column needs its table.
 */
export const agentRunning = (now: Date): SQL<boolean> => sql<boolean>`${sql`EXISTS (
  SELECT 1 FROM ${objects} INNER JOIN ${runs} ON ${runs.objectId} = ${objects.id}
  WHERE ${objects.tenantId} = ${creationSessions.tenantId} AND ${objects.kind} = ${SESSION_OBJECT_KIND}
    AND ${objects.refId} = ${creationSessions.id}::text AND ${runs.tenantId} = ${creationSessions.tenantId}
    AND ${and(eq(runs.kind, RUN_KIND), eq(runs.status, 'running'), gte(runs.updatedAt, new Date(now.getTime() - RUN_SILENT_AFTER_MS)))})`}`;

/**
 * One change of places at a time per ground: the next one reads what this one wrote. Held until the transaction ends. THE ONE ORDER: the
 * rows of the sessions it changes are locked first, in the order of their ids, and then the ground.
 */
export async function lockGround(tx: Tx, { tenantId, segmentId }: WorldGround): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`session-ground:${tenantId}:${segmentId ?? ''}`}, 0))`);
}

/** A session somebody placed, as the rule for where it stands takes it. `mine`: the person asking is in it. */
export interface PlacedSession extends PlacedOnGround<PlacedSessionArea> { title: string; mine: boolean }

/**
 * Every session somebody placed on this ground, with the area as it is stored. All of them, also the one the question is about: where one
 * stands can depend on any other (`standingOn`). Ask with the ground locked when something is written by the answer. Without a `userId`
 * none of them is the person's own.
 */
export async function placedSessions(db: Db | Tx, { tenantId, segmentId }: WorldGround, userId?: string): Promise<PlacedSession[]> {
  const rows = await (db as Db).select({
    id: creationSessions.id, title: creationSessions.title, createdAt: creationSessions.createdAt, area: creationSessions.worldArea,
    mine: userId === undefined ? sql<boolean>`false` : sql<boolean>`${boardsOfMember(userId).isMember}`,
  }).from(creationSessions)
    .where(scopedToTenant(creationSessions, tenantId, standsIn(segmentId), isNotNull(creationSessions.worldArea)));
  return rows.flatMap(({ area: stored, createdAt, ...row }) => {
    const area = readSessionArea(stored);
    return isPlacedArea(area) ? [{ ...row, createdAt: createdAt.toISOString(), area }] : [];
  });
}

/** Those sessions on the ground each of them is shown on (`standPlaced`), without `selves` and without those that find no ground. */
export function standingOn(sites: readonly FixedSite[], placed: readonly PlacedSession[], selves: readonly string[] = []): PlacedSession[] {
  const shown = standPlaced(ISLAND, placed, sites);
  return placed.flatMap((one) => {
    const area = selves.includes(one.id) ? undefined : shown.get(one.id);
    return area ? [{ ...one, area }] : [];
  });
}
