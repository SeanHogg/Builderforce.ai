import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { benchRun, spans } from "./benchRun.test-util.js";
import { checkBudgets, measuredFor, updatedBaseline, type Baseline } from "./baseline.js";
import { buildReport } from "./report.js";

const baseline: Baseline = {
  schemaVersion: 1,
  headroom: 0.25,
  defaults: { route: { p50Ms: 5 }, "kernel:model_request": { p50Ms: 30, per: "turn" } },
  prompts: { "read-only": { maxModelTurns: 2, maxToolCalls: 1 } },
};

const report = (routeMs: number, modelRequestMs: number, overrides = {}) => buildReport("replay", [{
  run: benchRun({ workflow: spans([["route", undefined, routeMs], ["kernel", "model_request", modelRequestMs]]), ...overrides }), drift: [],
}]);

describe("checkBudgets", () => {
  it("passes a run inside every budget", () => {
    expect(checkBudgets(report(4, 50), baseline)).toEqual([]);
  });

  it("names each breach: a stage p95, a per-turn stage, model turns and tool calls", () => {
    const breaches = checkBudgets(report(9, 80, { modelTurns: { code: 2 }, toolCalls: [{ ordinal: 0, name: "a" }, { ordinal: 1, name: "b" }] }), baseline);
    expect(breaches.map((b) => b.metric)).toEqual(["route p50 ms", "kernel:model_request p50 ms/turn", "tool calls"]);
    expect(breaches[1]).toMatchObject({ budget: 30, measured: 40 });
  });

  it("does not gate live or record mode", () => {
    const live = { ...report(900, 900), mode: "live" as const };
    expect(checkBudgets(live, baseline)).toEqual([]);
  });

  it("regression: a per-turn budget holds the p50 of each run's OWN ratio, not a p50 divided by a p50", () => {
    // Run A: 100 ms over 1 turn (100/turn). Run B: 100 ms over 10 turns (10/turn). p50(ms)/p50(turns) = 100/1 would say 100; the
    // median of the runs' own ratios (nearest rank of [10, 100]) is 10.
    const runs = [{ code: 1 }, { code: 10 }].map((modelTurns) => ({ run: benchRun({ modelTurns, workflow: spans([["kernel", "model_request", 100]]) }), drift: [] }));
    const cell = buildReport("replay", runs).cells[0]!;
    expect(measuredFor(cell, "kernel:model_request", { per: "turn" })).toBe(10);
    expect(measuredFor(cell, "kernel:model_request", {})).toBe(100);
  });

  it("does not count a stage the run never reached as a breach", () => {
    expect(measuredFor(report(1, 1).cells[0]!, "spawn", {})).toBeUndefined();
  });
});

describe("updatedBaseline", () => {
  it("writes the measured p95 + 25% per stage, keeping each stage's per-unit, and the measured maximums", () => {
    const next = updatedBaseline(report(8, 80), baseline);
    const prompt = next.prompts["read-only"]!;
    expect(prompt.stages?.route).toEqual({ p50Ms: 23 });
    expect(prompt.stages?.["kernel:model_request"]).toEqual({ p50Ms: 55, per: "turn" });
    expect(prompt.maxModelTurns).toBe(2);
    expect(prompt.maxToolCalls).toBe(1);
    expect(prompt.maxPromptTokensPerTurn).toBe(63);
    expect(next.defaults).toBe(baseline.defaults);
  });

  it("keeps the budgets of prompts the report did not run", () => {
    const withOther = { ...baseline, prompts: { ...baseline.prompts, greeting: { maxModelTurns: 0 } } };
    expect(updatedBaseline(report(1, 1), withOther).prompts.greeting).toEqual({ maxModelTurns: 0 });
  });
});

describe("baseline.json", () => {
  it("seeds the §2 per-step targets and a budget for every prompt of the suite", () => {
    const shipped = JSON.parse(readFileSync(fileURLToPath(new URL("../baseline.json", import.meta.url)), "utf8")) as Baseline;
    expect(shipped.headroom).toBe(0.25);
    expect(shipped.defaults["opening:context_pack"]).toEqual({ p50Ms: 400 });
    expect(shipped.defaults["kernel:model_request"]).toEqual({ p50Ms: 30, per: "turn" });
    expect(Object.keys(shipped.prompts).sort()).toEqual(["greeting", "memory-recall", "multi-edit-test", "plan-only", "read-only", "single-edit", "spawn-child", "stop-midrun"]);
  });
});
