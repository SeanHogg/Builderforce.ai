/**
 * The two "run stopped" replies share ONE sentence builder; these pin each reply's exact words, so the shared builder can never
 * change what a contained run says (Phase 0: the pipeline's output does not change).
 */
import { describe, expect, it } from "vitest";
import { budgetContainedReply, sharedBudgetContainedReply } from "../../src/policy/budget/usd.js";

describe("budgetContainedReply", () => {
  it("says the cap, what was spent, that nothing was rolled back, and how to go on", () => {
    expect(budgetContainedReply(250_000, 200_000)).toBe(
      "Run stopped: it reached its $2.00 spend budget ($2.50 spent). "
        + "Nothing was rolled back — the changes made so far are in place. Ask to continue to resume from here, "
        + 'or raise the "builderforce.maxRunBudgetUsd" setting (0 turns the cap off).',
    );
  });

  it("says the spend is a floor when calls had no price", () => {
    expect(budgetContainedReply(250_000, 200_000, 2)).toContain(
      "(at least $2.50 spent — 2 calls had no known price and were charged at an estimate). Nothing was rolled back",
    );
  });
});

describe("sharedBudgetContainedReply", () => {
  it("says what the shared ledger has left against what the next turn needs, and how to go on", () => {
    expect(sharedBudgetContainedReply(100_000, 5_000, 20_000)).toBe(
      "Run stopped: the shared spend budget has $0.05 left, less than the $0.20 the next turn is expected to cost ($1.00 spent). "
        + "Nothing was rolled back — the changes made so far are in place. Ask to continue once the budget has room again.",
    );
  });

  it("says the spend is a floor when a call had no price", () => {
    expect(sharedBudgetContainedReply(100_000, 5_000, 20_000, 1)).toContain(
      "(at least $1.00 spent — 1 call had no known price and was charged at an estimate). Nothing was rolled back",
    );
  });
});
