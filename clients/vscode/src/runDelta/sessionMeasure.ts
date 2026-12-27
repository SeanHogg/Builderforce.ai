/**
 * Measures a session's {@link PreparedDelta}: the static tier, then (optionally) the L3 analyzers, bounded by ONE budget.
 *
 * The L3 tier is `measureL3` (`analyzers/l3Phase.ts`), the one phase 2 of a run uses. What differs: the static delta STANDS
 * when the recompute fails, and an analyzer still running at the budget is reported not measured (`failed` / `timeout`).
 * Every failure is reported through `onError`.
 */

import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import { keepDuplicates, type AnalyzeTier } from "./analyzers/duplicatesPort";
import { failedTier, measureL3 } from "./analyzers/l3Phase";
import type { PreparedDelta } from "./preparedPorts";

/** Default budget of a session delta (a session's delta is asked for, not on a run's synchronous path). */
export const SESSION_DELTA_BUDGET_MS = 120_000;

export interface SessionMeasureDeps {
  compute(prepared: PreparedDelta, signal?: AbortSignal): Promise<RunDelta>;
  /** The L3 analyzers of the repository. Absent: the static tier alone. */
  analyze?: AnalyzeTier;
  onError(error: unknown): void;
  /** Today, ISO date (osv data age). */
  today?(): string;
}

export async function measureSession(
  root: string, prepared: PreparedDelta, deps: SessionMeasureDeps, opts: { signal?: AbortSignal; budgetMs?: number } = {},
): Promise<RunDelta> {
  const budget = new AbortController();
  // The budget running out is a TimeoutError (what a duplicates measurement on its own budget tells from a cancel); a cancel carries its own reason.
  const stop = (): void => budget.abort(opts.signal?.aborted ? opts.signal.reason : new DOMException("session delta budget", "TimeoutError"));
  const budgetMs = opts.budgetMs ?? SESSION_DELTA_BUDGET_MS;
  const deadlineAt = Date.now() + budgetMs;
  const timer = setTimeout(stop, budgetMs);
  if (opts.signal?.aborted) stop();
  opts.signal?.addEventListener("abort", stop, { once: true });
  try {
    const staticDelta = await deps.compute(prepared, budget.signal);
    const analyze = deps.analyze;
    if (!analyze) return staticDelta;
    try {
      const { delta } = await measureL3(root, prepared, {
        // An analyzer that returns only after the budget is not trusted: its tools are not measured.
        analyze: async (r, p, signal) => { const out = await analyze(r, p, signal, undefined, deadlineAt); return signal.aborted ? keepDuplicates(failedTier("timeout"), out) : out; },
        // The recompute is not under the analyzers' budget: a timeout still yields a delta with them not measured.
        compute: (p) => deps.compute(p, opts.signal),
        onError: deps.onError, ...(deps.today ? { today: deps.today } : {}),
      }, budget.signal);
      return delta;
    } catch (error) {
      deps.onError(error);
      return staticDelta;
    }
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", stop);
  }
}
