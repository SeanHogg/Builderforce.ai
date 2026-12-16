import { describe, expect, it } from "vitest";
import { worldBudgetMeter } from "./worldBudget.js";

describe("worldBudgetMeter", () => {
  it("reads the running total against the cap in dollars, naming which cap it is", () => {
    expect(worldBudgetMeter({ spentMc: 250_000, capMc: 1_000_000, budgetCap: "day" })).toEqual({ spent: 2.5, cap: 10, period: "day" });
    expect(worldBudgetMeter({ spentMc: 0, capMc: 500_000, budgetCap: "month" })).toEqual({ spent: 0, cap: 5, period: "month" });
  });

  it("has no meter without a cap", () => {
    expect(worldBudgetMeter({ spentMc: 250_000, budgetCap: "day" })).toBeUndefined();
  });
});
