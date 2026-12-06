import { nextCronTime } from '../../domain/workflowSchedule';
import { reportCaughtError } from '../observability/caughtErrorReporter';

/** `next` is null when the cron is well-formed but unsatisfiable (e.g. Feb 31). */
export type SafeNextCron = { next: Date | null } | { invalid: string };

/** Route-side convenience: next instant from now, or null (invalid/unsatisfiable → unarmed). */
export function nextRunOrNull(expr: string, tz = 'UTC'): Date | null {
  const r = safeNextCronTime(expr, new Date(), tz);
  return 'invalid' in r ? null : r.next;
}

/**
 * The ONE place a stored cron expression is turned into its next instant.
 * `nextCronTime` THROWS on a malformed expression; a sweep must never let that
 * abort the pass or leave a row due forever. This reports the error and returns
 * an `invalid` marker so the caller can skip / disarm just that row.
 */
export function safeNextCronTime(expr: string, after: Date, tz = 'UTC', source = 'application/workflow/safeNextCronTime.ts'): SafeNextCron {
  try {
    return { next: nextCronTime(expr, after, tz) };
  } catch (err) {
    reportCaughtError(err, { source, operation: 'safeNextCronTime', context: { logMessage: `[cron] malformed cron "${expr}"`, details: err } });
    return { invalid: err instanceof Error ? err.message : 'invalid cron' };
  }
}
