/**
 * ONE time-budgeted yield for long synchronous-feeling loops (journal decode, file read, folds): the loop calls the
 * returned `pause()` as often as it likes (per frame, per chunk) and it gives the thread back to the event loop only
 * when a SLICE of `budgetMs` of work has passed since the last time it did. A loop of 1,400 frames therefore yields a
 * handful of times, never blocking the host for more than about one budget, instead of queueing behind every other
 * task 1,400 times (each `setImmediate` is a full lap of the event loop, and a busy extension host makes each lap long).
 *
 * `clients/vscode/src/shared/timeBudgetedYield.ts` — reuse it, do not write a second one.
 */

/** Work done between two yields (about the longest the host may be blocked at a time). */
export const YIELD_BUDGET_MS = 40;

export interface TimeBudgetedYieldOptions {
  budgetMs?: number;
  now?: () => number;
  /** What a real yield does: default, one lap of the event loop. */
  yieldNow?: () => Promise<void>;
}

const lap = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

export function createTimeBudgetedYield(options: TimeBudgetedYieldOptions = {}): () => Promise<void> {
  const budgetMs = options.budgetMs ?? YIELD_BUDGET_MS;
  const now = options.now ?? Date.now;
  const yieldNow = options.yieldNow ?? lap;
  let sliceStart = now();
  return async () => {
    if (now() - sliceStart < budgetMs) return;
    await yieldNow();
    sliceStart = now();
  };
}
