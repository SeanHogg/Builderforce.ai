/**
 * After a board save: when it switched an object's own schedule on (or changed one), tell the session's clock
 * (WC-G023) — the same one alarm `armSessionSchedule` arms, which now reads the object schedules too. A save that changed
 * nothing about schedules costs nothing here. Never throws: a board save must not fail because its alarm could not arm;
 * the failure is reported, and the next schedule save or arming repairs it.
 */
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { armSessionSchedule } from './armSessionSchedule';
import { objectSchedulesNeedArming } from './objectSchedules';

interface BoardObject { id: string; content: unknown }

export async function armAfterBoardSave(env: Env, sessionId: string, before: readonly BoardObject[], after: readonly BoardObject[]): Promise<void> {
  if (!objectSchedulesNeedArming(before, after)) return;
  try {
    await armSessionSchedule(env, sessionId);
  } catch (error) {
    reportCaughtError(error, { source: 'application/schedule/armObjectSchedules.ts', operation: 'armAfterBoardSave', context: { sessionId } });
  }
}
