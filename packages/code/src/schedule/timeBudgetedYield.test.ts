import { describe, expect, it, vi } from "vitest";
import { createTimeBudget, YIELD_BUDGET_MS } from "./index.js";

describe("@builderforce/code/schedule createTimeBudget", () => {
  it("yields only once a slice of budgetMs has passed, then starts a new slice", async () => {
    let t = 0;
    const yieldNow = vi.fn(async () => {});
    const budget = createTimeBudget({ budgetMs: 25, now: () => t, yieldNow });
    t = 24;
    expect(budget.due()).toBe(false);
    await budget.pause();
    expect(yieldNow).not.toHaveBeenCalled();
    t = 25;
    await budget.pause();
    expect(yieldNow).toHaveBeenCalledTimes(1);
    expect(budget.due()).toBe(false);
  });

  it("defaults to the shared 40 ms budget", () => {
    expect(YIELD_BUDGET_MS).toBe(40);
    let t = 0;
    const budget = createTimeBudget({ now: () => t, yieldNow: async () => {} });
    t = 39;
    expect(budget.due()).toBe(false);
    t = 40;
    expect(budget.due()).toBe(true);
  });
});
