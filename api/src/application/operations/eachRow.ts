/**
 * eachRow — the ONE per-row isolation helper for operation bodies (O3).
 *
 * An operation that handles many rows must not let one bad row stop the rest, and the failure must
 * be REPORTED, never swallowed. That used to be a hand-written `try { … } catch { reportCaughtError }`
 * inside every sweep's loop; it is this helper now, so a sweep body holds only what it does to a row.
 *
 * The same helper covers the shapes those hand-written catches took: write failure state after the report
 * (`onError`), `break` on the first failure (`stopOnError`) or on a condition (`STOP_ROWS`, `signal`), `continue`
 * (return early), and a bounded-concurrency pool with an optional deadline (`concurrency`, `deadlineAt`: the
 * shared `runBoundedPool`), so a pooled sweep needs no catch of its own either.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { runBoundedPool } from '../runtime/boundedPool';

export interface RowTally {
  /** Rows handled without throwing. */
  processed: number;
  /** Rows whose handler threw (each reported). */
  failed: number;
  /** Rows never started because `deadlineAt` passed. Present only when a `deadlineAt` was given. */
  notReached?: number;
  /** Rows started, in order (the last one started is a rotation's resume point). Present only when a `deadlineAt` was given. */
  started?: number;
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
  /**
   * What else a failed row must do, AFTER it is reported: write failure state (`status = 'failed'`, a backoff,
   * a "retry later" stamp), notify. Its own failure is reported too (`<operation>.onError`) and never escapes.
   */
  onError?: (row: T, error: unknown, index: number) => void | Promise<void>;
  /** Stop starting rows after the first failed one (the old `break` in the catch). Rows not reached are neither processed nor failed. */
  stopOnError?: boolean;
  /** Checked before every row; once it is aborted no further row starts (a budget, a shutdown). */
  signal?: { readonly aborted: boolean };
  /** Rows in flight at once. Default 1: sequential, for rows that share one database client and one rate budget. */
  concurrency?: number;
  /** Epoch-ms after which no NEW row starts (never mid-row); the tally then carries `notReached`. */
  deadlineAt?: number;
}

/** Returned by a handler to end the loop early without it being a failure (the old `break`). */
export const STOP_ROWS = Symbol('eachRow.stop');

/**
 * Handle `rows` one after another (or `concurrency` at a time). A throwing handler is reported and counted, and
 * the loop goes on (unless `stopOnError`). A handler that returns {@link STOP_ROWS} stops further rows from starting;
 * returning early is the old `continue`.
 */
export async function eachRow<T>(
  rows: readonly T[],
  options: EachRowOptions<T>,
  handle: (row: T, index: number) => Promise<void | typeof STOP_ROWS>,
): Promise<RowTally> {
  const tally: RowTally = { processed: 0, failed: 0 };
  let stopped = false;
  const pool = await runBoundedPool(
    rows,
    { limit: options.concurrency ?? 1, ...(options.deadlineAt !== undefined ? { deadlineAt: options.deadlineAt } : {}) },
    async (row, index) => {
      if (stopped || options.signal?.aborted) return;
      try {
        const outcome = await handle(row, index);
        tally.processed += 1;
        if (outcome === STOP_ROWS) stopped = true;
      } catch (error) {
        tally.failed += 1;
        reportCaughtError(error, {
          source: options.source,
          operation: options.operation,
          ...(options.level ? { level: options.level } : {}),
          ...(options.describe ? { context: options.describe(row) } : {}),
        });
        if (options.onError) await runOnError(options, row, error, index);
        if (options.stopOnError) stopped = true;
      }
    },
  );
  if (options.deadlineAt !== undefined) {
    tally.notReached = pool.notReached;
    tally.started = pool.started;
  }
  return tally;
}

export interface ReportedStepOptions {
  /** The module path, as `reportCaughtError` wants it (`application/x/y.ts`). */
  source: string;
  /** The operation name, as `reportCaughtError` wants it. */
  operation: string;
  /** Identifying context for the failure (an id, a tenant), never a secret. */
  context?: Record<string, unknown>;
  /** `warning` for a failure that is expected and retried. */
  level?: 'error' | 'warning';
}

/**
 * ONE best-effort step that is not a row (a prune, a cursor read, an advisory notification): a failure is REPORTED and
 * `fallback` stands in for the step's result, so the pass goes on. The step-shaped counterpart of {@link eachRow}.
 */
export async function reportedStep<T>(options: ReportedStepOptions, step: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await step();
  } catch (error) {
    reportCaughtError(error, {
      source: options.source,
      operation: options.operation,
      ...(options.level ? { level: options.level } : {}),
      ...(options.context ? { context: options.context } : {}),
    });
    return fallback;
  }
}

async function runOnError<T>(options: EachRowOptions<T>, row: T, error: unknown, index: number): Promise<void> {
  try {
    await options.onError!(row, error, index);
  } catch (hookError) {
    reportCaughtError(hookError, { source: options.source, operation: `${options.operation}.onError`, level: 'warning' });
  }
}
