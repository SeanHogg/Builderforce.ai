/**
 * runRetry - the ONE definition of a `run.retry` step (PRD 51). A turn the model could not finish - cut off by the output ceiling, or a
 * tool call the provider could not parse - is recovered by the shared kernel and the delivery ladder on EVERY surface; this is where that
 * recovery is counted and named, so the trace says the same thing whichever surface ran the turn. Pure over the turn's facts.
 */

import type { TurnInterruption } from "./surface.js";

/** How many interrupted turns in a row a run recovers from before the turn tail reports it. */
export const MAX_INTERRUPTED_RETRIES = 2;

/** One recovery from an interrupted turn, as the trace records it. */
export interface RunRetry {
  reason: "truncated" | "malformed";
  attempt: number;
  max: number;
}

/** What the retry counter reads and writes. */
export interface RetryFacts {
  /** Interrupted turns in a row so far (reset by a turn that finished). */
  retries?: number;
}

/**
 * The retry an interrupted turn is, or undefined when the turn finished. Counts consecutive interruptions on `facts`: a turn that finishes
 * clears the count. An interruption past `MAX_INTERRUPTED_RETRIES` is still named (with `attempt > max`) so the trace shows every one;
 * when every retry is spent the behaviour stays the turn-tail notice and no extra row.
 */
export function nextRetry(facts: RetryFacts, interruption: TurnInterruption | undefined): RunRetry | undefined {
  if (!interruption) {
    facts.retries = 0;
    return undefined;
  }
  facts.retries = (facts.retries ?? 0) + 1;
  return {
    reason: interruption === "truncated" ? "truncated" : "malformed",
    attempt: facts.retries,
    max: MAX_INTERRUPTED_RETRIES,
  };
}
