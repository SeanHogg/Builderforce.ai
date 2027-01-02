/**
 * THE board-graph write executor: the one place a board's replacement graph is committed (WC-G023).
 *
 * `creationGraphStatements` builds the seven ordered statements; this runs them as ONE batch and then does what every
 * board write owes afterwards that is not part of the board's own rows: an object's own "run on its own" schedule folds
 * into the session's one alarm (`armObjectSchedulesFor`, which also decides WHO may arm it). Every writer — the in-product graph save, the command batch, the
 * server-side rewrite (`rewriteBoardGraph`: agent tools, ceremony minutes) and the public `/api/v1/boards` API — goes
 * through here, so a post-commit hook is added ONCE and no writer can forget it. A unit test fails if a second
 * `db.batch(creationGraphStatements` appears anywhere else.
 *
 * It is also where a room a newer client made survives an older one: a write that would lower it without declaring it understands
 * the stored version keeps the stored design (`guardStoredRooms`), the rest is saved, and the kept rooms are returned as `refused`.
 *
 * It does not catch: a lost revision race throws out of the batch exactly as before, and each caller translates it its own
 * way (409, "not written"). What follows a successful commit (the World's list, the arming, the history cap) never throws.
 */
import { eq } from 'drizzle-orm';
import { storedSessionMarksOf } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { creationSessionObjects } from '../../infrastructure/database/schema';
import { pruneBoardHistory } from '../creation/boardHistoryCap';
import { creationGraphStatements, type CreationGraphWrite } from '../creation/creationGraphWriter';
import { guardStoredRooms, type KeptRooms, type RefusedRoom } from '../creation/storedRoomGuard';
import { worldMarksChanged } from '../creation/worldMarksChanged';
import { armObjectSchedulesFor } from '../schedule/armObjectSchedules';

export interface CommitBoardGraphOptions {
  /** The board's objects as they were before this write, when the caller already holds them; otherwise they are read here. */
  before?: ReadonlyArray<{ id: string; content: unknown }>;
  /** `guardStoredRooms`' answer for this very write, when the caller needed it first: its objects are written in place of the write's own. */
  kept?: KeptRooms;
  /** The board's stored preview as the caller read it, which tells whether the World has to read this session again (`worldMarksChanged`). */
  previewBefore: { preview: unknown };
  /** Statements that must commit in the SAME transaction (a presence row), appended after the graph's own. */
  extraStatements?: unknown[];
}

async function storedObjects(db: Db, sessionId: string): Promise<Array<{ id: string; content: unknown }>> {
  return db
    .select({ id: creationSessionObjects.id, content: creationSessionObjects.content })
    .from(creationSessionObjects)
    .where(eq(creationSessionObjects.sessionId, sessionId));
}

export async function commitBoardGraph(db: Db, env: Env, write: CreationGraphWrite, options: CommitBoardGraphOptions): Promise<{ refused: RefusedRoom[] }> {
  const before = options.before ?? await storedObjects(db, write.sessionId);
  const { objects, refused } = options.kept ?? await guardStoredRooms(db, write.sessionId, before, write.objects);
  const statements = creationGraphStatements(db, { ...write, objects });
  if (options.extraStatements) statements.push(...options.extraStatements);
  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  await worldMarksChanged(env, write.tenantId, options.previewBefore.preview, storedSessionMarksOf(objects));
  await armObjectSchedulesFor(db, env, {
    sessionId: write.sessionId,
    tenantId: write.tenantId,
    saverUserId: write.authorUserId ?? null,
    before,
    after: objects.map((object) => ({ id: object.id, content: object.content })),
  });
  await pruneBoardHistory(db, env, write);
  return { refused };
}
