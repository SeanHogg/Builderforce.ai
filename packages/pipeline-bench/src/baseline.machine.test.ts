import { describe, expect, it } from "vitest";
import { checkBudgets, updatedBaseline, type Baseline } from "./baseline.js";
import { benchRun, spans } from "./benchRun.test-util.js";
import { compareReports } from "./compare.js";
import { machineSpeed, type MachineSpeed } from "./machineSpeed.js";
import { buildReport, type BenchReport } from "./report.js";
import { renderMarkdown } from "./reportMarkdown.js";

const REFERENCE_MS = 10;
/** A machine `times` slower than the reference. */
const machine = (times: number): MachineSpeed => machineSpeed([REFERENCE_MS * times], "Test CPU", REFERENCE_MS);

const baseline: Baseline = {
  schemaVersion: 1,
  headroom: 0.25,
  machineReferenceMs: REFERENCE_MS,
  defaults: {},
  prompts: {
    "plan-only": { stages: { "surface:host_model_setup": { p50Ms: 15 } } },
    "spawn-child": { stages: { kernel: { p50Ms: 62 } } },
  },
};

/** The two cells that failed CI: the cloud host's model setup, and the VSIX spawn-child kernel. */
const replay = (setupMs: number, kernelMs: number, on?: MachineSpeed): BenchReport => ({
  ...buildReport("replay", [
    { run: benchRun({ surface: "cloud", promptId: "plan-only", workflow: spans([["surface", "host_model_setup", setupMs]]) }), drift: [] },
    { run: benchRun({ surface: "vscode", promptId: "spawn-child", workflow: spans([["kernel", undefined, kernelMs]]) }), drift: [] },
  ]),
  ...(on ? { machine: on } : {}),
});

const setupBreach = { promptId: "plan-only", surface: "cloud", metric: "surface:host_model_setup p50 ms", budget: 15 };
const kernelBreach = { promptId: "spawn-child", surface: "vscode", metric: "kernel p50 ms", budget: 62 };

describe("ms budgets on a slower machine", () => {
  it("regression: the failed CI run (setup 18 vs 15, kernel 69 vs 62) on a machine 1.25 times slower is no breach", () => {
    expect(checkBudgets(replay(18, 69, machine(1.25)), baseline)).toEqual([]);
  });

  it("the same times on a machine at full speed are a real slowdown and breach", () => {
    const expected = [{ ...setupBreach, measured: 18 }, { ...kernelBreach, measured: 69 }];
    expect(checkBudgets(replay(18, 69, machine(1)), baseline)).toEqual(expected);
    expect(checkBudgets(replay(18, 69, machine(0.5)), baseline)).toEqual(expected);
  });

  it("a slowdown beyond the machine's own breaches, showing the unscaled budget, the factor and the scaled limit", () => {
    const report = replay(20, 69, machine(1.25));
    const breaches = checkBudgets(report, baseline);
    expect(breaches).toEqual([{ ...setupBreach, measured: 20, factor: 1.25, limit: 18.75 }]);
    const md = renderMarkdown(report, [], breaches);
    expect(md).toContain("| metric | budget | measured | machine factor | scaled limit |");
    expect(md).toContain("| plan-only | cloud | surface:host_model_setup p50 ms | 15 | 20 | 1.25 | 18.8 |");
    expect(md).toContain("Test CPU · workload median 12.5 ms (samples 12.5) · reference 10 ms · ms budgets × 1.25");
    expect(md).not.toContain("past the cap");
  });

  it("past the cap the budgets stretch no further, so a slowdown still breaches, and the report says the machine is past it", () => {
    const report = replay(30, 69, machine(2));
    const breaches = checkBudgets(report, baseline);
    expect(breaches).toEqual([{ ...setupBreach, measured: 30, factor: 1.5, limit: 22.5 }]);
    expect(renderMarkdown(report, [], breaches)).toContain("This machine is 2 times slower than the reference, past the cap of 1.5");
  });

  it("without a reference the budgets are not scaled, and the report says it is not calibrated", () => {
    const report = replay(18, 50, machineSpeed([40], "Test CPU"));
    expect(checkBudgets(report, baseline)).toEqual([{ ...setupBreach, measured: 18 }]);
    expect(renderMarkdown(report, [], [])).toContain("not calibrated");
  });

  it("never scales model turns, tool calls or prompt tokens", () => {
    const exact: Baseline = { ...baseline, prompts: { "plan-only": { maxModelTurns: 2, maxToolCalls: 0, maxPromptTokensPerTurn: 99 } } };
    const report: BenchReport = {
      ...buildReport("replay", [{ run: benchRun({ promptId: "plan-only", modelTurns: { code: 3 }, usage: { inputTokens: 300, outputTokens: 1, cacheReadTokens: 0 } }), drift: [] }]),
      machine: machine(1.5),
    };
    expect(checkBudgets(report, exact).map(({ metric, budget, measured, factor }) => ({ metric, budget, measured, factor }))).toEqual([
      { metric: "model turns", budget: 2, measured: 3, factor: undefined },
      { metric: "tool calls", budget: 0, measured: 1, factor: undefined },
      { metric: "prompt tokens/turn", budget: 99, measured: 100, factor: undefined },
    ]);
  });
});

describe("updatedBaseline on a slower machine", () => {
  it("writes ms budgets normalised to the reference machine and keeps the pinned reference", () => {
    const next = updatedBaseline(replay(50, 250, machine(1.25)), baseline);
    // 50 / 1.25 = 40 → max(50, 55); 250 / 1.25 = 200 → max(250, 215).
    expect(next.prompts["plan-only"]!.stages).toEqual({ "surface:host_model_setup": { p50Ms: 55 } });
    expect(next.prompts["spawn-child"]!.stages).toEqual({ kernel: { p50Ms: 250 } });
    expect(next.machineReferenceMs).toBe(REFERENCE_MS);
  });

  it("regression: a machine faster than the reference does not write tighter budgets", () => {
    expect(updatedBaseline(replay(10, 50, machine(0.5)), baseline)).toEqual(updatedBaseline(replay(20, 100, machine(1)), baseline));
  });

  it("treats a missing, zero or non-finite ratio as 1", () => {
    const expected = updatedBaseline(replay(20, 100), baseline);
    for (const ratio of [undefined, 0, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(updatedBaseline(replay(20, 100, { ...machineSpeed([10], "Test CPU"), ratio }), baseline)).toEqual(expected);
    }
  });

  it("writes the same budgets as the same code measured on the reference machine, in whole ms", () => {
    expect(updatedBaseline(replay(24, 120, machine(1.2)), baseline)).toEqual(updatedBaseline(replay(20, 100, machine(1)), baseline));
    expect(updatedBaseline(replay(1, 1, machine(1.25)), baseline).prompts["plan-only"]!.stages).toEqual({ "surface:host_model_setup": { p50Ms: 16 } });
  });
});

describe("compare with a report that carries the machine", () => {
  it("reads an older report, which has none, on either side", () => {
    const older = replay(18, 69);
    const newer = JSON.parse(JSON.stringify(replay(18, 69, machine(1.25)))) as BenchReport;
    expect(compareReports(older, newer)).toEqual(compareReports(older, older));
    expect(compareReports(newer, older)).toEqual(compareReports(older, older));
  });
});
