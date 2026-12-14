import { describe, expect, it } from "vitest";
import { worstStepLag, type StepLagSample } from "./perfStepBudgets";
import { judgeBudgets } from "./perfBaseline";
import { perfBaselineForTests } from "./perfBaseline.test-util";

const row = (step: string, p99Ms: number, maxMs: number): StepLagSample => ({ step, p99Ms, maxMs });
const SCAN = ["builderforce.rescanCodebase", "builderforce.workspace.runComposerCommand /scan", "builderforce.openKnowledgeGraph"];

describe("worstStepLag", () => {
  const rows = [
    row("activate", 20, 150),
    row(SCAN[0], 40, 190),
    row(SCAN[1], 75, 120),
    row(SCAN[2], 10, 60),
    row("200 composer input lines x3", 300, 900),
  ];

  it("takes the largest value of the field over the named steps only", () => {
    expect(worstStepLag(rows, SCAN, "p99Ms")).toBe(75);
    expect(worstStepLag(rows, SCAN, "maxMs")).toBe(190);
    expect(worstStepLag(rows, ["activate"], "maxMs")).toBe(150);
  });

  it("is NaN when a named step never ran, recorded a NaN, or no step is named (missing evidence fails)", () => {
    expect(worstStepLag(rows, [...SCAN, "not a step"], "p99Ms")).toBeNaN();
    expect(worstStepLag([row("activate", Number.NaN, 10)], ["activate"], "p99Ms")).toBeNaN();
    expect(worstStepLag(rows, [], "maxMs")).toBeNaN();
  });
});

describe("regression: the typing-only eventLoopP99Ms (35370b479) does not hide stalls in activation or the scan", () => {
  const baseline = perfBaselineForTests();
  const failing = (measured: Parameters<typeof judgeBudgets>[1]): string[] =>
    judgeBudgets(baseline, measured).filter((r) => !r.pass).map((r) => r.name);

  it("checks in the requested ceilings: overall p99 and scan-step p99 <= 80 ms, activation and scan max stall <= 200 ms", () => {
    const { budgets } = baseline;
    expect(budgets.eventLoopOverallP99Ms.max).toBeLessThanOrEqual(80);
    expect(budgets.scanStepP99Ms.max).toBeLessThanOrEqual(80);
    expect(budgets.activationMaxStallMs.max).toBeLessThanOrEqual(200);
    expect(budgets.scanMaxStallMs.max).toBeLessThanOrEqual(200);
    expect(budgets.eventLoopMaxStallMs.max).toBeLessThanOrEqual(1500);
  });

  it("fails a run whose typing is smooth but whose scan stalls (the stall the typing-only window cannot see)", () => {
    const rows = [row("activate", 10, 90), row(SCAN[0], 180, 1200), row(SCAN[1], 60, 150), row(SCAN[2], 5, 40)];
    expect(failing({
      eventLoopP99Ms: 20,
      eventLoopOverallP99Ms: 168,
      eventLoopMaxStallMs: 1200,
      activationMaxStallMs: worstStepLag(rows, ["activate"], "maxMs"),
      scanStepP99Ms: worstStepLag(rows, SCAN, "p99Ms"),
      scanMaxStallMs: worstStepLag(rows, SCAN, "maxMs"),
    })).toEqual(["eventLoopOverallP99Ms", "scanStepP99Ms", "scanMaxStallMs"]);
  });

  it("regression: strict scan and activation bounds use fractional samples", () => {
    for (const name of ["eventLoopOverallP99Ms", "activationMaxStallMs", "scanStepP99Ms", "scanMaxStallMs"] as const) {
      const limit = baseline.budgets[name].max;
      expect(failing({ [name]: limit - 0.1 })).toEqual([]);
      expect(failing({ [name]: limit })).toEqual([name]);
      expect(failing({ [name]: limit + 0.1 })).toEqual([name]);
    }
  });

  it("fails an activation stall even when every other step is within budget", () => {
    const rows = [row("activate", 30, 450), row(SCAN[0], 20, 100), row(SCAN[1], 20, 100), row(SCAN[2], 20, 100)];
    expect(failing({ activationMaxStallMs: worstStepLag(rows, ["activate"], "maxMs"), scanMaxStallMs: worstStepLag(rows, SCAN, "maxMs") }))
      .toEqual(["activationMaxStallMs"]);
  });

  it("fails when a scan step never recorded a row (NaN), so a broken step cannot pass the gate", () => {
    const rows = [row("activate", 10, 50), row(SCAN[0], 10, 50)];
    expect(failing({ scanStepP99Ms: worstStepLag(rows, SCAN, "p99Ms") })).toEqual(["scanStepP99Ms"]);
  });
});
