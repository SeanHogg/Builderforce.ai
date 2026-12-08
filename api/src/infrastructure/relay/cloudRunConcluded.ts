import { and, eq } from 'drizzle-orm';
import type { Db } from '../database/connection';
import { executions } from '../database/schema';
import type { DurableErrorReporter } from '../../application/observability/durableErrorReporter';
import { TERMINAL_EXECUTION_STATUSES } from '../../domain/execution/Execution';
import type { ExecutionStatus } from '../../domain/shared/types';

/** Set once the run is known terminal (told via `/concluded`, or read from the row).
 *  Sticky until cleanup, so no later tick or cancel poll needs the DB to know it. */
const CONCLUDED_KEY = 'concluded';

/**
 * How long a "not concluded" answer from the row is trusted before re-reading it. The
 * alarm re-arms per LLM step and the engine's cancel watcher polls every 2s, so an
 * uncached check was several Neon round trips per tick for an answer that almost never
 * changes. A cancel through RuntimeService tells this DO directly (`/concluded`), so
 * this window only delays what nobody signals — a reaper fail, a cancel from an older
 * isolate — by at most 10s.
 */
const CONCLUDED_RECHECK_MS = 10_000;

/** Whether the run already reached a terminal state, cached (see {@link CONCLUDED_RECHECK_MS}). */
export class RunConcludedCheck {
  /** When the row last said "not concluded" (in memory: an evicted DO just re-reads). */
  private notConcludedCheckedAt = 0;

  constructor(
    private readonly db: Db,
    private readonly storage: DurableObjectStorage,
    private readonly reportError: DurableErrorReporter,
  ) {}

  /** Remember (sticky until {@link clear}) that the run concluded elsewhere. */
  async mark(): Promise<void> {
    await this.storage.put(CONCLUDED_KEY, true);
  }

  /** Forget the flag and the cache — a fresh start, or the run's cleanup. */
  async clear(): Promise<void> {
    await this.storage.delete(CONCLUDED_KEY);
    this.notConcludedCheckedAt = 0;
  }

  /**
   * True when the run already reached a terminal state, so this tick must not
   * attempt another transition.
   *
   * An alarm can legitimately arrive after the run is over: Cloudflare retries a
   * failed alarm, a deploy re-runs an evicted one, `staleExecutionReaper` may
   * have already failed the row, or a human cancelled mid-tick. In each case
   * `RuntimeService.update` could only throw `Cannot complete an execution in
   * status '<terminal>'` — and forcing it through would clobber a cancellation.
   * Skipping is the correct outcome, not an error worth reporting.
   *
   * Fails OPEN (returns false) so a transient read error still lets the run
   * conclude — the domain guard remains the backstop.
   *
   * Cached: a terminal answer is sticky in storage; a "not concluded" one is trusted
   * for {@link CONCLUDED_RECHECK_MS}. `fresh` always reads the row — the start and the
   * terminal transitions, where a stale "no" could clobber a cancellation, use it.
   */
  async isConcluded(run: { executionId: number; tenantId: number }, opts?: { fresh?: boolean }): Promise<boolean> {
    if (await this.storage.get<boolean>(CONCLUDED_KEY)) return true;
    if (!opts?.fresh && Date.now() - this.notConcludedCheckedAt < CONCLUDED_RECHECK_MS) return false;
    try {
      const [row] = await this.db
        .select({ status: executions.status })
        .from(executions)
        .where(and(eq(executions.id, run.executionId), eq(executions.tenantId, run.tenantId)))
        .limit(1);
      const concluded = TERMINAL_EXECUTION_STATUSES.includes(row?.status as ExecutionStatus);
      if (concluded) await this.storage.put(CONCLUDED_KEY, true);
      else this.notConcludedCheckedAt = Date.now();
      return concluded;
    } catch (error) {
      this.reportError(error, {
        operation: 'isAlreadyConcluded',
        level: 'warning',
        context: { executionId: run.executionId },
      });
      return false;
    }
  }
}
