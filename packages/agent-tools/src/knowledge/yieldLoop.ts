/**
 * knowledge/yieldLoop.ts — cooperative yielding for the long synchronous loops of the code pack's conversion
 * (`repoGraphToExtracted`, `analysisToExtracted`: one hash per file node, tens of thousands of files).
 *
 * The code pack runs in a worker where the host has one (the VS Code extension's L3 worker); where it does not (a web host,
 * the in-thread fallback), a loop that never yields holds the thread for seconds. {@link mapYielding} hands the event loop a
 * macrotask every {@link YIELD_EVERY} items and looks at the caller's signal at each one.
 *
 * Pure of host APIs (`setTimeout` exists on every surface). Worker-safe.
 */

import { createTimeBudgetedYield } from './timeBudgetedYield.js';

/** The size of one slice of the conversions' work (callers and tests size their inputs by it); the yield itself is time-budgeted. */
export const YIELD_EVERY = 500;

/** One macrotask: timers, I/O and input get a turn. */
export const yieldToEventLoop = (): Promise<void> => new Promise<void>((resolve) => { setTimeout(resolve, 0); });

/** Items between two looks at the time budget: the clock is read this often, never per item. */
const BUDGET_CHECK_EVERY = 16;

/**
 * `items.map(fn)`, giving the event loop a turn whenever a slice of work has used its time budget (`pause`, default the ONE
 * `createTimeBudgetedYield` over a macrotask): a slice is bounded by TIME, so an item that costs a millisecond and one that
 * costs a microsecond both leave the thread free about every 40 ms. Resolves null when `signal` aborted at a check (the work is
 * abandoned, nothing partial is returned). The result is identical to a plain map for a signal that never aborts.
 */
export async function mapYielding<T, U>(
    items: readonly T[],
    fn: (item: T, index: number) => U,
    signal?: AbortSignal,
    pause: () => Promise<void> = createTimeBudgetedYield({ yieldNow: yieldToEventLoop }),
): Promise<U[] | null> {
    const out: U[] = [];
    for (let i = 0; i < items.length; i++) {
        if (i > 0 && i % BUDGET_CHECK_EVERY === 0) {
            await pause();
            if (signal?.aborted) return null;
        }
        out.push(fn(items[i]!, i));
    }
    return signal?.aborted ? null : out;
}
