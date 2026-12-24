import { describe, expect, it } from "vitest";
import { benchRun, spans } from "./benchRun.test-util.js";
import { compareReports, type BenchReportFile } from "./compare.js";
import { buildReport, type BenchRecord } from "./report.js";

/** A report over `cells`: each `[promptId, surface, endToEndMs per repeat, kernel ms per repeat]`. */
function report(cells: [string, string, number[], number[]][], extra: Partial<BenchReportFile> = {}): BenchReportFile {
  const records: BenchRecord[] = cells.flatMap(([promptId, surface, ends, kernel]) => ends.map((endToEndMs, i) => ({
    run: benchRun({ promptId, surface, endToEndMs, workflow: spans([["start", undefined, 5], ["kernel", "model_request", kernel[i]!]]) }),
    drift: [],
  })));
  return { ...buildReport("replay", records), ...extra };
}

describe("regression: compareReports", () => {
  it("matches cells by (promptId, surface) and lists the unmatched ones apart, never as zero", () => {
    const before = report([["a", "cloud", [100, 110, 120], [50, 50, 50]], ["b", "cloud", [200], [80]], ["c", "vscode", [10], [5]]]);
    const after = report([["a", "cloud", [90, 95, 99], [40, 40, 40]], ["b", "cloud", [180], [70]], ["d", "vscode", [10], [5]]]);
    const result = compareReports(before, after);
    expect(result.matched).toBe(2);
    expect(result.unmatched).toEqual({ before: [{ promptId: "c", surface: "vscode" }], after: [{ promptId: "d", surface: "vscode" }] });
    const cell = result.metrics.find((m) => m.name === "cell_p50_ms")!;
    expect(cell).toEqual({ name: "cell_p50_ms", before: [110, 200], after: [95, 180] });
    expect(result.metrics.find((m) => m.name === "cell_p95_ms")).toEqual({ name: "cell_p95_ms", before: [120, 200], after: [99, 180] });
    expect(result.metrics.find((m) => m.name === "model_turns")).toEqual({ name: "model_turns", before: 4, after: 4 });
    expect(result.metrics.find((m) => m.name === "tool_calls")).toEqual({ name: "tool_calls", before: 2, after: 2 });
    expect(result.metrics.map((m) => m.name)).toEqual(expect.arrayContaining(["overhead_p50_ms", "overhead_p95_ms"]));
  });

  it("treats a missing breaches / newFindings field as unmeasured, not 0", () => {
    const before = report([["a", "cloud", [100], [50]]]);
    const after = report([["a", "cloud", [90], [40]]], { breaches: [], newFindings: [] });
    const result = compareReports(before, after);
    expect(result.unmeasured).toEqual(["budget_breaches", "new_findings"]);
    expect(result.metrics.some((m) => m.name === "budget_breaches" || m.name === "new_findings")).toBe(false);
  });

  it("counts breaches and new findings when both reports carry them", () => {
    const before = report([["a", "cloud", [100], [50]]], { breaches: [{}, {}], newFindings: [{}] });
    const after = report([["a", "cloud", [90], [40]]], { breaches: [{}], newFindings: [] });
    const result = compareReports(before, after);
    expect(result.metrics).toEqual(expect.arrayContaining([
      { name: "budget_breaches", before: 2, after: 1 },
      { name: "new_findings", before: 1, after: 0 },
    ]));
    expect(result.unmeasured).toEqual([]);
  });

  it("with no matched cell, every cell metric is unmeasured", () => {
    const result = compareReports(report([["a", "cloud", [100], [50]]]), report([["b", "cloud", [100], [50]]]));
    expect(result.matched).toBe(0);
    expect(result.metrics).toEqual([]);
    expect(result.unmeasured).toEqual(["cell_p50_ms", "cell_p95_ms", "overhead_p50_ms", "overhead_p95_ms", "model_turns", "tool_calls", "budget_breaches", "new_findings"]);
  });

  it("reads each matched stage's per-run samples through run-delta's paired statistics", () => {
    const steady = Array.from({ length: 12 }, (_, i) => 100 + (i % 3));
    const faster = steady.map((v) => v / 2);
    const before = report([["a", "cloud", steady, steady]]);
    const after = report([["a", "cloud", faster, faster]]);
    const effects = compareReports(before, after).stageEffects;
    const kernel = effects.find((e) => e.stage === "kernel:model_request")!;
    expect(kernel).toMatchObject({ promptId: "a", surface: "cloud", pairs: 12, withinNoise: false, significance: { method: "wilcoxon-signed-rank" } });
    expect(kernel.afterMs!).toBeLessThan(kernel.beforeMs!);
    // An unchanged stage (start: 5 ms every run) does not clear the bar.
    expect(effects.find((e) => e.stage === "start")).toMatchObject({ withinNoise: true });
  });

  it("refuses a file that is not a bench report", () => {
    expect(() => compareReports({} as BenchReportFile, report([]))).toThrow(/before/);
  });
});
