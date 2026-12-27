/**
 * The engine's binding for `analyze_run_efficiency`: the run's own trace by default, a handed-in trace validated first, budgets
 * validated as finite non-negative numbers, the port built once per run state, and the tool offered by every run's registry (it is
 * not in agent-tools' core catalog).
 */
import { describe, expect, it, vi } from "vitest";
import { freshTally, tallyTurn, tallyTurnAsked } from "../../src/telemetry/runTally.js";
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

it("dispatches live performance checks through the shared registry and honors static-check", async () => {
  const telemetry = freshTally();
  const port = runEfficiencyPortOf({ ...freshState(TEST_POLICY), telemetry });
  const registry = registryOf({} as never);
  const dispatch = (granted = true) => registry.dispatch("analyze_run_efficiency",
    { performance: { current: true, limits: { tokens: { max: 5 }, modelTurns: { max: 2 } } } },
    { caps: { capabilities: new Set(granted ? ["static-check"] : []) }, runEfficiency: port } as never);
  expect((await dispatch(false)).data.ok).toBe(false);
  tallyTurnAsked(telemetry);
  expect((await dispatch()).data.status).toBe("unmeasured");
  tallyTurn(telemetry, "model", { inputTokens: 5, outputTokens: 1 });
  expect((await dispatch()).data).toMatchObject({ status: "fail", measured: { tokens: 6, modelTurns: 1 } });
  tallyTurnAsked(telemetry);
  tallyTurn(telemetry, "model", undefined);
  expect((await dispatch()).data.status).toBe("unmeasured");
});

it("dispatches source review and bounded performance repair", async () => {
  const { rememberPerformanceRead, performanceRepair } = await import("../../src/policy/finish/performance.js");
  const state = freshState(TEST_POLICY);
  const before = "const matches = ids.map(id => index.has(id))";
  const source = "const matches = ids.map(id => rows.includes(id))";
  let reads = 0;
  const caps = { capabilities: new Set(["static-check","repo.read"]), repoRead: {
    readFile: async () => ({ ok: true, content: ++reads === 1 ? source : before + ";" }),
  } };
  const result = await registryOf({} as never).dispatch("analyze_run_efficiency", { performance: { source, before } },
    { caps, runEfficiency: runEfficiencyPortOf(state) } as never);
  expect(result.data).toMatchObject({ status: "review", added: [{ rule: "repeated-scan" }] });
  const ctx = { state, ports: { capabilities: caps } } as never;
  rememberPerformanceRead(state,{ ok: true, path: "a.ts", offset: 1, content: before });
  state.writtenPaths = ["a.ts"];
  expect(await performanceRepair(ctx)).toContain("repeated-scan");
  expect(await performanceRepair(ctx)).toBeNull();
  expect(await performanceRepair(ctx)).toBeNull();
  expect(reads).toBe(2);
});

it("uses language-aware comparisons on finish and rechecks only once", async () => {
  const { rememberPerformanceRead,performanceRepair } = await import("../../src/policy/finish/performance.js");
  const state = freshState(TEST_POLICY);
  const path = "queries/users.sql";
  const before = "SELECT email FROM users";
  const source = "SELECT email FROM users WHERE lower(email) LIKE '%org'";
  let reads = 0;
  const caps = { capabilities:new Set(["repo.read","static-check"]),repoRead:{
    readFile:async () => ({ok:true,content:++reads === 1 ? source : before}),
  }};
  const ctx = {state,ports:{capabilities:caps}} as never;
  rememberPerformanceRead(state,{ok:true,path,content:before,offset:1});
  state.writtenPaths = [path];
  expect(await performanceRepair(ctx)).toContain("predicate-function");
  expect(await performanceRepair(ctx)).toBeNull();
  expect(reads).toBe(2);
});

it.each([
  ["query.py", "def f(xs):\n    pass", "def f(xs):\n    for x in xs:\n        db.execute(x)"],
  ["query.rs", "fn f(xs: &[i32]) {}", "fn f(xs: &[i32]) { for x in xs { db.query(x); } }"],
])("regression: finish checks use the host parser for %s", async (path, before, content) => {
  const { duplicateSyntaxPort } = await import("@builderforce/code/parse/node");
  const { rememberPerformanceRead, performanceRepair } = await import("../../src/policy/finish/performance.js");
  const state = freshState(TEST_POLICY);
  const capabilities = {
    capabilities: new Set(["repo.read", "static-check"]),
    sourceTreeParse: duplicateSyntaxPort(),
    repoRead: { readFile: async () => ({ ok: true, content }) },
  };
  rememberPerformanceRead(state, { ok: true, path, content: before, offset: 1 });
  state.writtenPaths = [path];
  expect(await performanceRepair({ state, ports: { capabilities } } as never)).toContain("query-in-loop");
}, 30_000);

it("regression: the finish review reports a failed source read without revealing source text", async () => {
  const { rememberPerformanceRead, performanceRepair } = await import("../../src/policy/finish/performance.js");
  const state = freshState(TEST_POLICY);
  const path = "module.py";
  rememberPerformanceRead(state, { ok: true, path, content: "pass", offset: 1 });
  state.writtenPaths = [path];
  const capabilities = {
    capabilities: new Set(["repo.read", "static-check"]),
    repoRead: { readFile: async () => { throw new Error("private input"); } },
  };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    expect(await performanceRepair({ state, ports: { capabilities } } as never)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("performance"));
    expect(JSON.stringify(warn.mock.calls)).not.toContain("private input");
  } finally {
    warn.mockRestore();
  }
});
