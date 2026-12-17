import { describe, expect, it } from "vitest";
import { benchRun, spans } from "./benchRun.test-util.js";
import { checkBudgets, measuredFor, updatedBaseline, type Baseline } from "./baseline.js";
import { buildReport } from "./report.js";

const prior: Baseline = { schemaVersion: 1, headroom: 0.25, defaults: { "kernel:model_request": { p50Ms: 30, per: "turn" } }, prompts: {} };

/** A replay report of one cell (cloud, read-only), one run per entry: a `route` of `routeMs[i]` and a model request of `modelMs[i]` over 2 turns. */
const report = (routeMs: readonly number[], modelMs: readonly number[] = routeMs) => buildReport("replay", routeMs.map((ms, i) => ({
  run: benchRun({ workflow: spans([["route", undefined, ms], ["kernel", "model_request", modelMs[i]!]]) }), drift: [],
})));

describe("stage budgets gate on the p50", () => {
  // Real shapes from run 50084042037 (cloud greeting kernel [363,159,156,169,587]).
  const clean = report([160, 159, 156, 169, 158]);
  const budget = updatedBaseline(clean, prior);

  it("regression: the rewritten stage budget comes from the worst p50, under the p50Ms key", () => {
    const stages = budget.prompts["read-only"]!.stages!;
    // p50 of [156,158,159,160,169] = 159 → max(ceil(159 × 1.25), 159 + 15) = 199.
    expect(stages.route).toEqual({ p50Ms: 199 });
    // per turn: 159 / 2 = 79.5 → max(ceil(99.375), 94.5) = 100.
    expect(stages["kernel:model_request"]).toEqual({ p50Ms: 100, per: "turn" });
  });

  it("regression: a single 5× outlier among 5 samples does not breach a budget written from a clean run", () => {
    const spiky = report([160, 159, 800, 169, 158]);
    expect(spiky.cells[0]!.stages.find((s) => s.stage === "route")!.p95).toBe(800);
    expect(checkBudgets(spiky, budget)).toEqual([]);
  });

  it("regression: a cold first repeat does not breach either", () => {
    expect(checkBudgets(report([900, 159, 156, 169, 158]), budget)).toEqual([]);
  });

  it("regression: a median that really regressed past the budget breaches, labelled with the p50 it gated on", () => {
    const regressed = report([260, 255, 270, 250, 265], [160, 159, 156, 169, 158]);
    expect(measuredFor(regressed.cells[0]!, "route", {})).toBe(260);
    expect(checkBudgets(regressed, budget)).toEqual([{ promptId: "read-only", surface: "cloud", metric: "route p50 ms", budget: 199, measured: 260 }]);
  });

  it("regression: a per-turn median that regressed breaches with a per-turn p50 label", () => {
    const regressed = report([160, 159, 156, 169, 158], [400, 410, 420, 405, 415]);
    const breaches = checkBudgets(regressed, budget);
    expect(breaches).toEqual([{ promptId: "read-only", surface: "cloud", metric: "kernel:model_request p50 ms/turn", budget: 100, measured: 205 }]);
  });

  it("regression: the per-turn p50 is taken over each run's own ratio", () => {
    const cell = report([1, 1, 1], [100, 100, 100]).cells[0]!;
    const sample = cell.stages.find((s) => s.stage === "kernel")!;
    expect(sample.perTurnP50).toBe(50);
    expect(sample.perCallP50).toBe(100);
  });
});
