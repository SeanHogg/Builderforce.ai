/**
 * rearmScheduleReported — `rearmSchedule` for a `finally` block (O3).
 *
 * A due sweep advances a row's watermark whatever the row's body did, so a failing schedule paces out to its own
 * cadence instead of retrying every tick. That write must not replace the body's own error, so a failed write is
 * REPORTED here (never thrown, never swallowed). It is the one copy of the "watermark update failed" catch the due
 * sweeps each wrote.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { rearmSchedule } from './dueSchedules';

type RearmArguments = Parameters<typeof rearmSchedule>;

export async function rearmScheduleReported(
  db: RearmArguments[0],
  kind: RearmArguments[1],
  row: RearmArguments[2],
  input: RearmArguments[3],
  report: { source: string; operation: string },
): Promise<void> {
  try {
    await rearmSchedule(db, kind, row, input);
  } catch (error) {
    reportCaughtError(error, { ...report, context: { logMessage: 'watermark update failed', details: { id: row.id, error } } });
  }
}
