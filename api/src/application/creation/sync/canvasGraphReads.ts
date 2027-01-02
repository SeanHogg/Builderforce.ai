/**
 * The few reads the object and edge importers decide on, in one place: which board an
 * object or connection is on, which of a set of objects exist on a board, and how many a board holds. Reads only — every write goes
 * through `boardEditWriter` and the statement builders in `creationGraphWriter`.
 *
 * Every read is scoped through the board row's tenant, so an id belonging to another
 * tenant's board resolves to "nothing here", never to somebody else's board.
 */

import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import {
  creationSessionConnections,
  creationSessionObjects,
  creationSessions,
  users,
} from '../../../infrastructure/database/schema';
import { lockObjects, type LockedObject } from '../objectLocks';

/** Look up an object or connection within the board's tenant. */
async function boardOfItem(db: Db, table: typeof creationSessionObjects | typeof creationSessionConnections, tenantId: number, itemId: string): Promise<string | null> {
  const [row] = await db
    .select({ sessionId: table.sessionId })
    .from(table)
    .innerJoin(creationSessions, eq(creationSessions.id, table.sessionId))
    .where(and(eq(table.id, itemId), eq(creationSessions.tenantId, tenantId)))
    .limit(1);
  return row?.sessionId ?? null;
}

export async function boardOfObject(db: Db, tenantId: number, objectId: string): Promise<string | null> {
  return boardOfItem(db, creationSessionObjects, tenantId, objectId);
}

/** The connection's board in this tenant, or null. */
export async function boardOfConnection(db: Db, tenantId: number, connectionId: string): Promise<string | null> {
  return boardOfItem(db, creationSessionConnections, tenantId, connectionId);
}

/**
 * Which of `objectIds`, and of the objects at the stored ends of `connectionId`, are on this board: each by its id, with its lease.
 * Their rows stay locked until the push's transaction ends.
 */
export async function objectsOnBoard(db: Db, boardId: string, objectIds: readonly string[], connectionId?: string): Promise<Map<string, LockedObject>> {
  return new Map((await lockObjects(db, boardId, objectIds, connectionId)).map((object) => [object.id, object]));
}

/** The stored content of one object of this board; undefined when it is not there. */
export async function storedObjectContent(db: Db, boardId: string, objectId: string): Promise<unknown> {
  const [row] = await db
    .select({ content: creationSessionObjects.content })
    .from(creationSessionObjects)
    .where(and(eq(creationSessionObjects.sessionId, boardId), eq(creationSessionObjects.id, objectId)))
    .limit(1);
  return row?.content;
}

/** The name a person's transcript messages are attributed to, or null. */
export async function displayNameOf(db: Db, userId: string): Promise<string | null> {
  const [row] = await db.select({ name: users.displayName }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.name ?? null;
}

async function countBoardItems(db: Db, table: typeof creationSessionObjects | typeof creationSessionConnections, boardId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(table)
    .where(eq(table.sessionId, boardId));
  return Number(row?.count ?? 0);
}

export async function countBoardObjects(db: Db, boardId: string): Promise<number> {
  return countBoardItems(db, creationSessionObjects, boardId);
}

export async function countBoardConnections(db: Db, boardId: string): Promise<number> {
  return countBoardItems(db, creationSessionConnections, boardId);
}
