/**
 * THE object lock rule: what a person holding a short lease on an object keeps others from doing.
 *
 * While the lease runs, nobody else may change that object's CONTENT, take it off the board, or add, change
 * or remove a CONNECTION that starts or ends at it; it can still be moved. The board routes and the device
 * sync importers both decide here.
 */

import { and, asc, eq, gte, inArray, or, sql, type SQL } from 'drizzle-orm';
import { canonicalJson } from '@builderforce/local-first';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionConnections, creationSessionObjects } from '../../infrastructure/database/schema';
import { connectionInsertRow, uuidKey, type GraphConnectionInput } from './creationGraphWriter';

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

/** The board's objects that `which` picks, with their lease. */
const leasesOn = (db: Db, sessionId: string, which: SQL | undefined) => db
  .select({
    id: creationSessionObjects.id,
    content: creationSessionObjects.content,
    lockedBy: creationSessionObjects.lockedBy,
    lockExpiresAt: creationSessionObjects.lockExpiresAt,
  })
  .from(creationSessionObjects)
  .where(and(eq(creationSessionObjects.sessionId, sessionId), which));

/**
 * The board's objects that are named, and those at the stored ends of `connectionId`. Their rows stay locked until the transaction
 * ends, even if no lease exists yet. Always in the order of their ids, so two edits of the same two objects wait for each other and never both.
 */
export async function lockObjects(db: Db, sessionId: string, objectIds: readonly string[], connectionId?: string): Promise<LockedObject[]> {
  const { id, sessionId: board, sourceObjectId, targetObjectId } = creationSessionConnections;
  // Read as one array first, so that the objects are found by their key.
  const atItsEnds = connectionId === undefined ? undefined : sql`${creationSessionObjects.id} = ANY(ARRAY(
    SELECT unnest(ARRAY[${sourceObjectId}, ${targetObjectId}]) FROM ${creationSessionConnections} WHERE ${id} = ${connectionId} AND ${board} = ${sessionId}))`;
  const named = objectIds.length > 0 ? inArray(creationSessionObjects.id, [...objectIds]) : undefined;
  if (!named && !atItsEnds) return [];
  return leasesOn(db, sessionId, or(named, atItsEnds)).orderBy(asc(creationSessionObjects.id)).for('update');
}

/** The board's objects other people hold right now; of `objectIds` only, when they are named, which {@link lockObjects} locks. */
export async function objectsHeldByOthers(db: Db, sessionId: string, userId: string, now: Date, objectIds?: readonly string[]): Promise<LockedObject[]> {
  const found = objectIds ? await lockObjects(db, sessionId, objectIds) : await leasesOn(db, sessionId, gte(creationSessionObjects.lockExpiresAt, now));
  return found.filter((object) => heldByAnother(object, userId, now));
}

/** What the routes answer, as a 409, when a held object stands in the way of a change. */
export function objectLockedAnswer(held: LockedObject) {
  return {
    error: 'An object is being edited by another collaborator', code: 'OBJECT_LOCKED' as const,
    objectId: held.id, lockedBy: held.lockedBy, lockExpiresAt: held.lockExpiresAt,
  };
}

/** A change refused because somebody else holds `held`. */
export class ObjectLockedError extends Error {
  constructor(readonly held: LockedObject) {
    super(objectLockedAnswer(held).error);
    this.name = 'ObjectLockedError';
  }
}

/** The first held object that `incoming` (what those objects would become) leaves out or gives other content, or null. */
export function lockConflict<T extends LockedObject>(held: readonly T[], incoming: ReadonlyArray<{ id: string; content?: unknown }>): T | null {
  return held.find((locked) => {
    const candidate = incoming.find((object) => object.id === locked.id);
    // Canonical, not textual: `jsonb` hands the stored content back in its own key order.
    return !candidate || canonicalJson(candidate.content ?? null) !== canonicalJson(locked.content ?? null);
  }) ?? null;
}

/** Connections as they are stored, and as a change would leave them. */
export interface ConnectionChange {
  stored: readonly GraphConnectionInput[];
  incoming: readonly GraphConnectionInput[];
  /** The objects on the board after the change: a connection whose end leaves the board goes with it. All, when omitted. */
  objectIds?: ReadonlySet<string>;
}

const hasMetadata = ({ metadata }: GraphConnectionInput): boolean =>
  Boolean(metadata && typeof metadata === 'object' && Object.keys(metadata).length > 0);

/** Whether the writer would store the same connection. A whole-board save spells out how a connection without metadata is drawn: no change. */
function sameConnection(stored: GraphConnectionInput, incoming: GraphConnectionInput): boolean {
  const row = (edge: GraphConnectionInput) => canonicalJson({
    ...connectionInsertRow('', edge, null),
    id: uuidKey(edge.id), sourceObjectId: uuidKey(edge.sourceObjectId), targetObjectId: uuidKey(edge.targetObjectId),
    ...(hasMetadata(stored) ? {} : { metadata: null }),
  });
  return row(stored) === row(incoming);
}

/** The held object at an end of a connection that the change adds, changes or removes, or null. */
export function connectionLockConflict<T extends LockedObject>(held: readonly T[], { stored, incoming, objectIds }: ConnectionChange): T | null {
  if (held.length === 0) return null;
  const heldById = new Map(held.map((object) => [uuidKey(object.id), object]));
  const heldEnd = (edge: GraphConnectionInput): T | undefined =>
    heldById.get(uuidKey(edge.sourceObjectId)) ?? heldById.get(uuidKey(edge.targetObjectId));
  const before = new Map(stored.map((edge) => [uuidKey(edge.id), edge]));
  const left = objectIds && new Set([...objectIds].map(uuidKey));
  const kept = new Set<string>();
  for (const edge of incoming) {
    kept.add(uuidKey(edge.id));
    const was = before.get(uuidKey(edge.id));
    if (was && sameConnection(was, edge)) continue;
    const conflict = heldEnd(edge) ?? (was && heldEnd(was));
    if (conflict) return conflict;
  }
  for (const edge of stored) {
    if (kept.has(uuidKey(edge.id))) continue;
    if (left && !(left.has(uuidKey(edge.sourceObjectId)) && left.has(uuidKey(edge.targetObjectId)))) continue;
    const conflict = heldEnd(edge);
    if (conflict) return conflict;
  }
  return null;
}

/** {@link connectionLockConflict} for a whole-board save: what is stored is read only when somebody holds an object. */
export async function savedConnectionsLockConflict<T extends LockedObject>(
  db: Db, sessionId: string, held: readonly T[], saved: { objects: ReadonlyArray<{ id: string }>; connections: readonly GraphConnectionInput[] },
): Promise<T | null> {
  if (held.length === 0) return null;
  const stored = await db.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, sessionId));
  return connectionLockConflict(held, { stored, incoming: saved.connections, objectIds: new Set(saved.objects.map(({ id }) => id)) });
}
