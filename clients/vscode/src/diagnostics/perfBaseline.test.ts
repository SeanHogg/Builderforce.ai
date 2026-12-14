import { describe, expect, it } from "vitest";
import { BUDGET_NAMES, failedBudgets, formatBudgetTable, judgeBudgets, medianOfRepetitions, parsePerfBaseline } from "./perfBaseline";
import { perfBaselineForTests } from "./perfBaseline.test-util";

const budget = (max: number) => ({ max, unit: "ms", why: "an incident" });
const textOf = (over: Record<string, unknown> = {}, drop: string[] = []): string => {
  const budgets: Record<string, unknown> = Object.fromEntries(BUDGET_NAMES.map((name) => [name, budget(10)]));
  for (const name of drop) delete budgets[name];
  return JSON.stringify({ version: 1, budgets: { ...budgets, ...over } });
};

describe("parsePerfBaseline", () => {
  it("parses a complete baseline", () => {
    const baseline = parsePerfBaseline(textOf());
    expect(Object.keys(baseline.budgets).sort()).toEqual([...BUDGET_NAMES].sort());
    expect(baseline.budgets.activationMs).toEqual(budget(10));
  });

  it("rejects bad JSON, a missing budget, an unknown budget, a bad ceiling and an empty why", () => {
    expect(() => parsePerfBaseline("{nope")).toThrow(/not valid JSON/);
    expect(() => parsePerfBaseline(textOf({}, ["activationMs"]))).toThrow(/missing the budget "activationMs"/);
    expect(() => parsePerfBaseline(textOf({ surprise: budget(1) }))).toThrow(/does not know: surprise/);
    expect(() => parsePerfBaseline(textOf({ activationMs: { ...budget(1), max: -1 } }))).toThrow(/finite `max`/);
    expect(() => parsePerfBaseline(textOf({ activationMs: { ...budget(1), why: "  " } }))).toThrow(/needs a `why`/);
  });
});

describe("judgeBudgets and formatBudgetTable", () => {
  const baseline = parsePerfBaseline(textOf());

  it("passes a value at the ceiling, fails above it and on NaN, and skips what was not measured", () => {
    const rows = judgeBudgets(baseline, { activationMs: 10, eventLoopP99Ms: 11, hostHeapPeakMB: Number.NaN });
    expect(rows.map((row) => [row.name, row.pass])).toEqual([["hostHeapPeakMB", false], ["eventLoopP99Ms", false], ["activationMs", true]]);
    expect(failedBudgets(rows).map((row) => row.name)).toEqual(["hostHeapPeakMB", "eventLoopP99Ms"]);
  });

  it("prints one table with every row, PASS or FAIL", () => {
    const table = formatBudgetTable(judgeBudgets(baseline, { activationMs: 3, eventLoopP99Ms: 99 }));
    expect(table.split("\n")).toHaveLength(3);
    expect(table).toMatch(/activationMs\s+3 ms\s+<= 10\s+PASS/);
    expect(table).toMatch(/eventLoopP99Ms\s+99 ms\s+<= 10\s+FAIL/);
  });
});

describe("regression: the checked-in perf-baseline.json is complete and names the incident behind every budget", () => {
  it("loads, and every budget carries a why", () => {
    const baseline = perfBaselineForTests();
    for (const name of BUDGET_NAMES) expect(baseline.budgets[name].why.length, name).toBeGreaterThan(30);
  });

  it("regression: the starting budgets are not loosened without a reason", () => {
    const { budgets } = perfBaselineForTests();
    expect(budgets.hostHeapPeakMB.max).toBeLessThanOrEqual(600);
    expect(budgets.hostHeapIdleGrowthMB.max).toBeLessThanOrEqual(64);
    expect(budgets.eventLoopP99Ms.max).toBeLessThanOrEqual(150);
    expect(budgets.eventLoopMaxStallMs.max).toBeLessThanOrEqual(1500);
    expect(budgets.activationMs.max).toBeLessThanOrEqual(5000);
    expect(budgets.acpLogLinesPer1000.max).toBeLessThanOrEqual(5);
  });
});

describe("regression: typingDuringRunP99Ms guards the 2026-12-13 typing lag during an agent run", () => {
  it("is a known budget of the loader, checked in at 50 ms or less, naming the slow-commit incident", () => {
    expect(BUDGET_NAMES).toContain("typingDuringRunP99Ms");
    const { typingDuringRunP99Ms } = perfBaselineForTests().budgets;
    expect(typingDuringRunP99Ms.max).toBeLessThanOrEqual(50);
    expect(typingDuringRunP99Ms.unit).toBe("ms");
    expect(typingDuringRunP99Ms.why).toMatch(/slow commit/);
  });

  it("rejects a baseline without it", () => {
    expect(() => parsePerfBaseline(textOf({}, ["typingDuringRunP99Ms"]))).toThrow(/missing the budget "typingDuringRunP99Ms"/);
  });

  it("is judged like any budget: 50 passes, 51 fails", () => {
    const baseline = perfBaselineForTests();
    expect(judgeBudgets(baseline, { typingDuringRunP99Ms: 50 })[0].pass).toBe(true);
    expect(judgeBudgets(baseline, { typingDuringRunP99Ms: 51 })[0].pass).toBe(false);
  });
});

describe("medianOfRepetitions", () => {
  it("takes the middle value of an odd count and the mean of the two middle values of an even count, whatever the order", () => {
    expect(medianOfRepetitions([3, 1, 2])).toBe(2);
    expect(medianOfRepetitions([4, 1, 2, 3])).toBe(2.5);
    expect(medianOfRepetitions([7])).toBe(7);
  });

  it("is NaN for no repetitions or any NaN one, so missing evidence fails the budget", () => {
    expect(medianOfRepetitions([])).toBeNaN();
    expect(medianOfRepetitions([100, Number.NaN, 100])).toBeNaN();
  });

  it("does not mutate its input", () => {
    const samples = [3, 1, 2];
    medianOfRepetitions(samples);
    expect(samples).toEqual([3, 1, 2]);
  });
});

describe("regression: eventLoopP99Ms is judged on the median of the typing repetitions, so one noisy runner slice does not fail the release", () => {
  const baseline = perfBaselineForTests();
  const verdict = (samples: number[]): boolean => judgeBudgets(baseline, { eventLoopP99Ms: medianOfRepetitions(samples) })[0].pass;

  it("passes [112, 167, 133] (median 133) against the 150 ms ceiling", () => {
    expect(verdict([112, 167, 133])).toBe(true);
  });

  it("fails [160, 170, 165] (every repetition over budget: a real regression)", () => {
    expect(verdict([160, 170, 165])).toBe(false);
  });
});
