/** A budget stop that came from an estimate (an unpriced turn counted at a ceiling) is shown as one. */
import { describe, expect, it } from "vitest";
import type { WorkforceEvent } from "@builderforce/agent-workforce";
import { DEFAULT_WORLD_LABELS } from "./workforceLabels.js";
import { initialWorld, reduceWorld } from "./state.js";

const reached = (estimated?: true): WorkforceEvent => ({ type: "budget.threshold.reached", spentMc: 500, capMc: 400, ...(estimated ? { estimated } : {}), seq: 1, ts: 1 }) as WorkforceEvent;

describe("the world's budget stop", () => {
  it("regression: a stop counted from an estimate is flagged on the state", () => {
    expect(reduceWorld(initialWorld(), reached(true))).toMatchObject({ budgetReached: true, budgetEstimated: true });
  });

  it("a stop on measured prices is not flagged", () => {
    expect(reduceWorld(initialWorld(), reached())).toMatchObject({ budgetReached: true, budgetEstimated: false });
  });

  it("has its own label, distinct from the plain stop", () => {
    expect(DEFAULT_WORLD_LABELS.budgetReachedEstimated).not.toBe(DEFAULT_WORLD_LABELS.budgetReached);
  });
});
