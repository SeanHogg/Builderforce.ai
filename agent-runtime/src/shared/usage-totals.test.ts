import { describe, expect, it } from "vitest";
import { emptyUsageTotals, mergeUsageTotals } from "./usage-totals.js";

describe("usage totals", () => {
  it("returns a fresh zeroed object each time", () => {
    const first = emptyUsageTotals();
    first.input = 5;

    expect(Object.values(emptyUsageTotals()).every((value) => value === 0)).toBe(true);
  });

  it("adds every field and treats missing fields as zero", () => {
    const ones = emptyUsageTotals();
    for (const key of Object.keys(ones) as Array<keyof typeof ones>) {
      ones[key] = 1;
    }
    const target = emptyUsageTotals();

    mergeUsageTotals(target, ones);
    mergeUsageTotals(target, { totalCost: 2 });

    expect(target).toEqual({ ...ones, totalCost: 3 });
  });
});
