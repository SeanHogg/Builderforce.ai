import { describe, expect, it } from "vitest";
import { emptyUsageTotals } from "../../../../src/shared/usage-totals.js";
import { totalsOfDays, totalsOfSessions } from "./usage-selection-totals.ts";

const day = (date: string, input: number, missingCostEntries: number) => ({
  ...emptyUsageTotals(),
  date,
  input,
  missingCostEntries,
});

describe("usage selection totals", () => {
  it("regression: selected days report their missing cost entries instead of always 0", () => {
    const daily = [day("2026-12-01", 10, 2), day("2026-12-02", 20, 1), day("2026-12-03", 40, 5)];

    expect(totalsOfDays(daily, ["2026-12-01", "2026-12-02"])).toEqual({
      ...emptyUsageTotals(),
      input: 30,
      missingCostEntries: 3,
    });
    expect(totalsOfDays(daily, [])).toEqual(emptyUsageTotals());
  });

  it("sums sessions, skipping those without usage and treating absent costs as 0", () => {
    const usage = {
      input: 1,
      output: 2,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 3,
      totalCost: 0.5,
      missingCostEntries: 1,
    };
    expect(
      totalsOfSessions([
        { key: "a", usage },
        { key: "b", usage: null },
        { key: "c", usage: { ...usage, inputCost: 0.25 } },
      ]),
    ).toEqual({
      ...emptyUsageTotals(),
      input: 2,
      output: 4,
      totalTokens: 6,
      totalCost: 1,
      inputCost: 0.25,
      missingCostEntries: 2,
    });
  });
});
