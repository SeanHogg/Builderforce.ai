/**
 * WORK IN STEPS: a long read written once as a generator that stops after every few thousand items. A caller without a page to keep
 * alive runs it to the end (`finish`); a page runs it in slices and may stop it between two (`finishInSlices`).
 */

import { createTimeBudget, yieldUnthrottled, type TimeBudget } from '@builderforce/code/schedule';

export type Steps<T> = Generator<void, T, void>;

/** Items (vertices, triangles, words) read between two stops. */
export const STEP_ITEMS = 4_096;
/** Characters of text read between two stops. */
export const STEP_CHARACTERS = 65_536;
/** How long the page may be held at a time: less than a frame. */
export const SLICE_MS = 10;

/** The budget of work on a page: a slice, then a turn for the page. A tab in the background gets on with it as fast. */
export const sliceBudget = (): TimeBudget => createTimeBudget({ budgetMs: SLICE_MS, yieldNow: yieldUnthrottled });

/** Do it all now. */
export function finish<T>(steps: Steps<T>): T {
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
}

/**
 * Do it a slice at a time, giving the page a turn between two. Once `signal` aborts, nothing more is done but the work's own `finally`,
 * and the signal's reason is thrown.
 */
export async function finishInSlices<T>(steps: Steps<T>, signal?: AbortSignal): Promise<T> {
  try {
    signal?.throwIfAborted();
    const budget = sliceBudget();
    for (let step = steps.next(); ; step = steps.next()) {
      if (step.done) return step.value;
      if (!budget.due()) continue;
      await budget.pause();
      signal?.throwIfAborted();
    }
  } finally {
    // Only matters to work that was left halfway: it frees what it holds.
    steps.return(undefined as never);
  }
}

/** Hands `read` the place of each line, without building a list of them. What it returns is done before the next line. */
export function* eachLine(source: string, read: (start: number, end: number) => Steps<void> | void): Steps<void> {
  let stopped = 0;
  for (let start = 0; start < source.length;) {
    const newline = source.indexOf('\n', start);
    const end = newline < 0 ? source.length : newline;
    const more = read(start, end);
    if (more) yield* more;
    start = end + 1;
    if (start - stopped < STEP_CHARACTERS) continue;
    stopped = start;
    yield;
  }
}
