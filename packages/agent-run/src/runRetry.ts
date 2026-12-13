/**
 * runRetry - the ONE definition of a `run.retry` step (PRD 51). A turn the model could not finish - cut off by the output ceiling, or a
 * tool call the provider could not parse - is recovered by the shared kernel and the delivery ladder on EVERY surface; this is where that
 * recovery is counted and named, so the trace says the same thing whichever surface ran the turn. Pure over the turn's facts.
 */

import type { TurnInterruption } from "./surface.js";

/** How many interrupted turns in a row a run recovers from before the turn tail reports it. */
export const MAX_INTERRUPTED_RETRIES = 2;

/** What the model reads after a text reply the output limit cut short: the ONE continuation directive (the kernel's recovery and the channel rung say the same words). */
export const TRUNCATED_CONTINUE_DIRECTIVE =
  "Your last reply was cut off by the output limit. Continue exactly where it stopped, without repeating what you already wrote. If it is long, finish the part you were on and keep the rest short.";

/** What the model reads after a FINAL (tool-less) report the output limit cut short: finish the answer in place, briefly, with no more reasoning. */
export const TRUNCATED_FINAL_CONTINUE_DIRECTIVE =
  "Your final report was cut off by the output limit. Continue the report exactly where it stopped, without repeating what you already wrote and without reasoning at length. Finish it concisely. Do not call tools.";

/** One recovery from an interrupted turn, as the trace records it. */
export interface RunRetry {
  reason: "truncated" | "malformed";
  attempt: number;
  max: number;
}

/** What the retry counter reads and writes. */
export interface RetryFacts {
  /**
   * Interrupted turns in a row so far (reset by a turn that finished). It counts ALL consecutive interrupted turns - malformed or
   * truncated, with or without tool calls - so a mix of them shares ONE `MAX_INTERRUPTED_RETRIES` budget.
   */
  retries?: number;
  /** Consecutive FINAL (tool-less) turns the output limit cut short, so a final report has a budget of its own (`MAX_FINAL_CONTINUATIONS`). */
  finalTruncations?: number;
}

/** A truncated FINAL report is continued exactly once: a second cut-off settles on what was written. Its own budget, apart from the shared retries. */
export const MAX_FINAL_CONTINUATIONS = 1;

/**
 * Whether a truncated turn (already counted by `nextRetry`) is still owed a continuation. An ordinary turn: its attempt is within
 * `MAX_INTERRUPTED_RETRIES`. A FINAL turn (`final`): exactly {@link MAX_FINAL_CONTINUATIONS} continuation, whatever the shared budget has left.
 */
export function continuesTruncated(facts: RetryFacts, interruption: TurnInterruption | undefined, final = false): boolean {
  if (interruption !== "truncated") return false;
  return final ? (facts.finalTruncations ?? 0) <= MAX_FINAL_CONTINUATIONS : (facts.retries ?? 0) <= MAX_INTERRUPTED_RETRIES;
}

/**
 * The retry an interrupted turn is, or undefined when the turn finished. Counts consecutive interruptions on `facts`: a turn that finishes
 * clears the count. An interruption past `MAX_INTERRUPTED_RETRIES` is still named (with `attempt > max`) so the trace shows every one;
 * when every retry is spent the behaviour stays the turn-tail notice and no extra row.
 */
export function nextRetry(facts: RetryFacts, interruption: TurnInterruption | undefined, final = false): RunRetry | undefined {
  if (!interruption) {
    facts.retries = 0;
    facts.finalTruncations = 0;
    return undefined;
  }
  facts.retries = (facts.retries ?? 0) + 1;
  facts.finalTruncations = final && interruption === "truncated" ? (facts.finalTruncations ?? 0) + 1 : 0;
  return {
    reason: interruption === "truncated" ? "truncated" : "malformed",
    attempt: facts.retries,
    max: MAX_INTERRUPTED_RETRIES,
  };
}
