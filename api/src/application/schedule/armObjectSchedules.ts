/**
 * After a board save: when it switched an object's own schedule on (or changed one), tell the session's clock
 * (WC-G023) — the same one alarm `armSessionSchedule` arms, which now reads the object schedules too. A save that changed
 * nothing about schedules costs nothing here. Never throws: a board save must not fail because its alarm could not arm;
 * the failure is reported, and the next schedule save or arming repairs it.
 */
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { armSessionSchedule } from './armSessionSchedule';
import { objectSchedulesNeedArming, objectSchedulesOf } from './objectSchedules';

interface BoardObject { id: string; content: unknown }

/**
 * The sync path's arming, after a chunk's snapshot: `previous` (a read of the board's earlier snapshot) is only needed when the
 * board has an enabled object schedule NOW — with none there is nothing to arm (a schedule switched off disarms at the alarm's
 * next wake), so a chunk on a board without object schedules costs no second read. The snapshot is written from the chunk's
 * final committed state (the chunk's coalesced effects share it), so no schedule change is lost to the coalescing.
 */
export async function armAfterSyncedSnapshot(
  env: Env,
  sessionId: string,
  objects: readonly BoardObject[],
  previous: () => Promise<readonly BoardObject[]>,
): Promise<void> {
  if (objectSchedulesOf(objects, 'UTC').length === 0) return;
  await armAfterBoardSave(env, sessionId, await previous(), objects);
}

export async function armAfterBoardSave(env: Env, sessionId: string, before: readonly BoardObject[], after: readonly BoardObject[]): Promise<void> {
  if (!objectSchedulesNeedArming(before, after)) return;
  try {
    await armSessionSchedule(env, sessionId);
  } catch (error) {
    reportCaughtError(error, { source: 'application/schedule/armObjectSchedules.ts', operation: 'armAfterBoardSave', context: { sessionId } });
  }
}
