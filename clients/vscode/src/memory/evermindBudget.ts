/**
 * Evermind hooks with a deadline. `projectEvermindHooks` falls back to the recall snapshot when the
 * platform is KNOWN unreachable, but a platform that simply never answers (a black-holed network) would
 * hold the turn for the transport's own timeout. Each network hook gets one budget; late or failing, a
 * recall/answer is "no memory this turn" and the degradation is reported (`readOrDegrade`).
 */

import type { EvermindRunHooks } from "@seanhogg/builderforce-brain-embedded";
import { readOrDegrade } from "../shared/degradedRead";

/** A memory read that has not answered by now is left out of the turn. */
export const EVERMIND_READ_BUDGET_MS = 5_000;

export function evermindWithinBudget<H extends EvermindRunHooks | undefined>(
  hooks: H,
  budgetMs: number = EVERMIND_READ_BUDGET_MS,
  log?: (line: string) => void,
): H {
  if (!hooks) return hooks;
  const wrapped: EvermindRunHooks = {
    ...hooks,
    recall: (query) => readOrDegrade("project memory recall", () => hooks.recall(query), budgetMs, null, "the turn runs without recalled memory", log),
    ...(hooks.answer
      ? { answer: (query, options) => readOrDegrade("project memory answer", () => Promise.resolve(hooks.answer!(query, options)), budgetMs, null, "the turn asks the model instead", log) }
      : {}),
  };
  return wrapped as H;
}
