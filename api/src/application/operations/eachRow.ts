/**
 * eachRow — the ONE per-row isolation helper for operation bodies (O3).
 *
 * An operation that handles many rows must not let one bad row stop the rest, and the failure must
 * be REPORTED, never swallowed. That used to be a hand-written `try { … } catch { reportCaughtError }`
 * inside every sweep's loop; it is this helper now, so a sweep body holds only what it does to a row.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';

export interface RowTally {
  /** Rows handled without throwing. */
  processed: number;
  /** Rows whose handler threw (each reported). */
  failed: number;
}

export interface EachRowOptions<T> {
  /** The module path, as `reportCaughtError` wants it (`application/x/y.ts`). */
  source: string;
  /** The operation name, as `reportCaughtError` wants it. */
  operation: string;
  /** Identifying context for a failed row (an id, a tenant), never a secret. */
  describe?: (row: T) => Record<string, unknown>;
  /** `warning` for a row whose failure is expected and retried. */
  level?: 'error' | 'warning';
}

/**
 * Handle `rows` one after another. A throwing handler is reported and counted, and the loop goes on.
 * Sequential on purpose: a sweep's rows share one database client and one rate budget.
 */
export async function eachRow<T>(
  rows: readonly T[],
  options: EachRowOptions<T>,
  handle: (row: T, index: number) => Promise<void>,
): Promise<RowTally> {
  const tally: RowTally = { processed: 0, failed: 0 };
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    try {
      await handle(row, index);
      tally.processed += 1;
    } catch (error) {
      tally.failed += 1;
      reportCaughtError(error, {
        source: options.source,
        operation: options.operation,
        ...(options.level ? { level: options.level } : {}),
        ...(options.describe ? { context: options.describe(row) } : {}),
      });
    }
  }
  return tally;
}
