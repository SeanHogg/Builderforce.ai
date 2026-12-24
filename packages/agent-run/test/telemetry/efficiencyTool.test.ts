/**
 * The engine's binding for `analyze_run_efficiency`: the run's own trace by default, a handed-in trace validated first, budgets
 * validated as finite non-negative numbers, the port built once per run state, and the tool offered by every run's registry (it is
 * not in agent-tools' core catalog).
 */
import { describe, expect, it } from "vitest";
import { freshState } from "../../src/runState.js";
import { registryOf } from "../../src/runCatalog.js";
import { runEfficiencyPortOf } from "../../src/telemetry/efficiencyTool.js";
import { analyzeRunTrace } from "../../src/telemetry/runTrace.js";
import { TEST_POLICY } from "../support/policyContext.js";

const span = { stage: "route", ms: 1, startedAt: 0, step: 0 };

describe("runEfficiencyPortOf", () => {
  it("analyzes the run's OWN trace when none is handed in", () => {
    const state = { ...freshState(TEST_POLICY), spans: [span, span], invocations: 1 };
    const report = runEfficiencyPortOf(state).analyze();
    // A run that recorded spans took at least one step; a fresh tally vouches for 0 turns and 0 calls.
    expect(report).toEqual({ ...analyzeRunTrace({ spans: [span, span], steps: 1, turns: 0, calls: 0, invocations: 1 }) });
    expect((report!.findings as Array<{ location: string }>).map((f) => f.location)).toContain("route");
  });

  it("is undefined for a run whose host measured no spans", () => {
    expect(runEfficiencyPortOf(freshState(TEST_POLICY)).analyze()).toBeUndefined();
  });

  it("validates a handed-in trace, and refuses one that is not a trace or budgets that are not an object", () => {
    const port = runEfficiencyPortOf(freshState(TEST_POLICY));
    expect(port.analyze({ spans: [span], steps: 1 })).toEqual({ ...analyzeRunTrace({ spans: [span], steps: 1 }) });
    expect(() => port.analyze("x")).toThrow();
    expect(() => port.analyze({ spans: [span] }, 5)).toThrow();
  });

  it("regression: budgets are finite non-negative numbers; any other value, or an unknown key, is refused", () => {
    const port = runEfficiencyPortOf(freshState(TEST_POLICY));
    const trace = { spans: [span], steps: 1 };
    expect(port.analyze(trace, { orchestrationP50Ms: 50, telemetryWritesPerRun: 4, hotspotSelfShare: { "kernel": 0.5 } }))
      .toEqual({ ...analyzeRunTrace(trace, { orchestrationP50Ms: 50, telemetryWritesPerRun: 4, hotspotSelfShare: { kernel: 0.5 } }) });
    expect(() => port.analyze(trace, { orchestrationP50Ms: -1 })).toThrow(/orchestrationP50Ms/);
    expect(() => port.analyze(trace, { telemetryWritesPerRun: Number.NaN })).toThrow(/telemetryWritesPerRun/);
    expect(() => port.analyze(trace, { orchestrationP50Ms: "50" })).toThrow(/orchestrationP50Ms/);
    expect(() => port.analyze(trace, { hotspotSelfShare: { kernel: Infinity } })).toThrow(/hotspotSelfShare/);
    expect(() => port.analyze(trace, { surprise: 1 })).toThrow(/surprise/);
  });

  it("regression: the port is built once per run state, never per dispatch", () => {
    const state = freshState(TEST_POLICY);
    expect(runEfficiencyPortOf(state)).toBe(runEfficiencyPortOf(state));
    expect(runEfficiencyPortOf(freshState(TEST_POLICY))).not.toBe(runEfficiencyPortOf(state));
  });
});

describe("the run's registry", () => {
  it("offers analyze_run_efficiency with or without entry-point tools", () => {
    expect(registryOf({} as never).has("analyze_run_efficiency")).toBe(true);
    expect(registryOf({ tools: [] } as never).has("analyze_run_efficiency")).toBe(true);
  });
});
