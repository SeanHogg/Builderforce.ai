/**
 * Boards written by the server itself (a launch, an install, a sweep, a buyer's answer) rather than by the canvas or a device.
 *
 *  - A NEW board: {@link createBoardDirectly}. It commits with its preview, its first event and its first snapshot.
 *  - An EXISTING board: put {@link boardRevisionBump} beside the write, and call {@link boardWrittenDirectly} once the write has
 *    committed: once per board and run, not once per object.
 *
 * Either way the workspace's World list is read again, so what was added is seen without waiting for somebody to save.
 */
import { eq, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { pruneBoardHistory } from './boardHistoryCap';
import { boardSnapshotScheduler } from './boardSnapshotWriter';
import { newCreationSessionStatements, type NewCreationSession } from './creationGraphWriter';
import { worldMarksChanged } from './worldMarksChanged';
import { worldSessionsChanged } from './worldSessionsVersion';

export interface WrittenBoard { tenantId: number; sessionId: string }

/** Commits a new board in one batch. */
export async function createBoardDirectly(db: Db, env: Env | undefined, board: NewCreationSession): Promise<void> {
  const statements = newCreationSessionStatements(db, board).map((write) => write.statement);
  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  await worldSessionsChanged(env, board.tenantId);
}

/** The board moves one revision: that is what an open canvas notices, and what the next snapshot is stored under. */
export function boardRevisionBump(db: Db, board: WrittenBoard, at: Date = new Date()) {
  return db.update(creationSessions)
    .set({ canvasRevision: sql`${creationSessions.canvasRevision} + 1`, lastActivityAt: at, updatedAt: at })
    .where(scopedToTenant(creationSessions, board.tenantId, eq(creationSessions.id, board.sessionId)));
}

/** The snapshot, the preview and the World list of a board whose write has committed. Never throws: a failure is reported. */
export async function boardWrittenDirectly(db: Db, env: Env | undefined, board: WrittenBoard): Promise<void> {
  const refresh = boardSnapshotScheduler(
    db,
    undefined,
    (written) => pruneBoardHistory(db, env, written),
    (tenantId, before, now) => worldMarksChanged(env, tenantId, before, now),
  );
  await refresh(board.tenantId, board.sessionId)();
}
