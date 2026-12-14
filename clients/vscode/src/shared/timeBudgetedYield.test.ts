import { describe, expect, it } from "vitest";
import { createTimeBudgetedYield } from "./timeBudgetedYield";

describe("createTimeBudgetedYield", () => {
  it("regression: yields only once a slice of the budget has passed, not on every call", async () => {
    let clock = 0;
    let yields = 0;
    const pause = createTimeBudgetedYield({ budgetMs: 40, now: () => clock, yieldNow: async () => { yields += 1; } });
    for (let frame = 0; frame < 1_400; frame += 1) {
      clock += 0.1; // a frame is 0.1 ms of work: 140 ms in all
      await pause();
    }
    expect(yields).toBe(3); // 40 ms slices, never one lap per frame
  });

  it("starts a fresh slice after each yield", async () => {
    let clock = 0;
    let yields = 0;
    const pause = createTimeBudgetedYield({ budgetMs: 10, now: () => clock, yieldNow: async () => { yields += 1; clock += 5; } });
    clock = 10;
    await pause();
    await pause(); // the yield itself took 5 ms: still inside the new slice
    expect(yields).toBe(1);
    clock += 10;
    await pause();
    expect(yields).toBe(2);
  });

  it("the default yield really gives the event loop a lap", async () => {
    const pause = createTimeBudgetedYield({ budgetMs: 0 });
    let ran = false;
    setImmediate(() => { ran = true; });
    await pause();
    expect(ran).toBe(true);
  });
});
