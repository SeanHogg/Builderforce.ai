import { describe, expect, it } from "vitest";
import { createTimeBudget, createTimeBudgetedYield } from "./timeBudgetedYield";

describe("createTimeBudget", () => {
  it("due() is false until a slice of the budget has passed, then true; pause() yields only when due", async () => {
    let clock = 0;
    let yields = 0;
    const budget = createTimeBudget({ budgetMs: 40, now: () => clock, yieldNow: async () => { yields += 1; } });
    expect(budget.due()).toBe(false);
    clock = 39.9;
    expect(budget.due()).toBe(false);
    await budget.pause();
    expect(yields).toBe(0);
    clock = 40;
    expect(budget.due()).toBe(true);
    await budget.pause();
    expect(yields).toBe(1);
    // The yield restarted the slice.
    expect(budget.due()).toBe(false);
  });

  it("regression: createTimeBudgetedYield is the budget's pause — the same yields for the same clock", async () => {
    const run = async (make: (o: Parameters<typeof createTimeBudget>[0]) => () => Promise<void>): Promise<number> => {
      let clock = 0;
      let yields = 0;
      const pause = make({ budgetMs: 40, now: () => clock, yieldNow: async () => { yields += 1; } });
      for (let frame = 0; frame < 1_400; frame += 1) {
        clock += 0.1;
        await pause();
      }
      return yields;
    };
    expect(await run((o) => createTimeBudgetedYield(o))).toBe(3);
    expect(await run((o) => createTimeBudget(o).pause)).toBe(3);
  });
});
