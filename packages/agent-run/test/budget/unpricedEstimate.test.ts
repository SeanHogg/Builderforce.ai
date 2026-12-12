/** An unpriced turn is never $0 on a run's own meter: it is charged at the shared estimate and still counted as unpriced. */
import { describe, expect, it } from "vitest";
import { unknownTurnEstimateMc } from "@builderforce/spend-contract";
import { budgetContainedReply, localSpendMeter, usdBudget } from "../../src/index.js";

describe("localSpendMeter unpriced turns", () => {
  it("regression: an unpriced turn is charged an estimate (it was $0)", () => {
    const meter = localSpendMeter();
    meter.add(undefined, { inputTokens: 400_000, outputTokens: 100_000 });
    expect(meter.spentMc()).toBe(unknownTurnEstimateMc(500_000));
    expect(meter.spentMc()).toBeGreaterThan(0);
    expect(meter.unpricedCalls()).toBe(1);
  });

  it("charges the default-size estimate when the turn reports no usage", () => {
    const meter = localSpendMeter();
    meter.add(undefined);
    expect(meter.spentMc()).toBe(unknownTurnEstimateMc(undefined));
  });

  it("leaves a priced turn exactly as priced", () => {
    const meter = localSpendMeter();
    meter.add(1_234, { inputTokens: 9_999_999 });
    expect(meter.spentMc()).toBe(1_234);
    expect(meter.unpricedCalls()).toBe(0);
  });

  it("regression: a run of unpriced turns reaches its cap and is contained", () => {
    const meter = localSpendMeter();
    const budget = usdBudget(1, meter)!;
    // 2M tokens at the $75/Mtok estimate is $150, far over the $1 cap.
    budget.afterTurn({ inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(budget.beforeTurn()).toMatchObject({ kind: "contain", unpricedCalls: 1 });
  });

  it("says the unpriced calls were charged at an estimate", () => {
    expect(budgetContainedReply(260_000, 250_000, 2)).toContain("2 calls had no known price and were charged at an estimate");
  });
});
