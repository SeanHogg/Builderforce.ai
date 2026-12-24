import { describe, expect, it } from "vitest";
import { analyzeRunTrace, type RunOutcomeRow } from "@builderforce/agent-run";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { benchRecorder } from "./driverKit.js";
import { cellEfficiency, efficiencySummary, runEfficiencyOf, traceOf } from "./efficiencyFindings.js";
import { buildReport } from "./report.js";
import { renderMarkdown } from "./reportMarkdown.js";

type Trace = NonNullable<RunOutcomeRow["trace"]>;
const span = (stage: string, step = 0) => ({ stage, ms: 1, startedAt: 0, step });
/** A clean single-step trace: one of each once-per-run stage, all counts present. */
const clean: Trace = { spans: [span("route"), span("start"), span("kernel")], steps: 1, turns: 0, calls: 0, invocations: 1 };
/** `route` twice: a once-per-run stage repeated. */
const repeated: Trace = { ...clean, spans: [...clean.spans, span("route")] };
const row = (trace: Trace): RunOutcomeRow => ({ trace, efficiency: analyzeRunTrace(trace) } as RunOutcomeRow);

describe("traceOf / runEfficiencyOf", () => {
  it("prefers the run's own outcome-row trace over the driver's read-back one", () => {
    expect(traceOf({ outcomeRow: row(clean), trace: repeated })).toBe(clean);
    expect(traceOf({ trace: repeated })).toBe(repeated);
    expect(traceOf({})).toBeUndefined();
  });

  it("re-analyzes with the driver's telemetry-write count so write amplification is measured", () => {
    const report = runEfficiencyOf({ trace: clean, telemetryWrites: 6 })!;
    expect(report.findings.map((f) => f.ruleId)).toContain("efficiency.sink-write-amplification");
    expect(runEfficiencyOf({ trace: clean })!.unmeasured.some((u) => u.ruleId === "efficiency.sink-write-amplification")).toBe(true);
  });
});

describe("cellEfficiency", () => {
  it("is undefined when no repeat delivered a trace (not measured, never 0)", () => {
    expect(cellEfficiency([{}, {}])).toBeUndefined();
  });

  it("counts every finding in any repeat once, first-seen order", () => {
    expect(cellEfficiency([{ outcomeRow: row(clean) }, { trace: repeated }, { trace: repeated }]))
      .toMatchObject({ efficiencyFindings: 1, efficiencyFailed: ["efficiency.cardinality-exceeded@route"] });
    expect(cellEfficiency([{ trace: clean }])).toMatchObject({ efficiencyFindings: 0, efficiencyFailed: [] });
  });

  it("regression: a finding below error severity is not a failure", () => {
    const report = analyzeRunTrace(repeated);
    const warned = { ...report, findings: report.findings.map((f) => ({ ...f, severity: "warning" })) };
    expect(cellEfficiency([{ outcomeRow: { trace: repeated, efficiency: warned } as RunOutcomeRow }]))
      .toMatchObject({ efficiencyFindings: 0, efficiencyFailed: [] });
  });

  it("counts the rules the repeats measured and the ones they could not", () => {
    const cell = cellEfficiency([{ trace: clean }])!;
    expect(cell.efficiencyMeasured).toBeGreaterThan(0);
    expect(cell.efficiencyUnmeasured).toBeGreaterThan(0);
    // A trace with no counts: the count-held rules cannot be measured.
    expect(cellEfficiency([{ trace: { spans: [] } }])!.efficiencyUnmeasured).toBeGreaterThan(0);
  });
});

describe("efficiencySummary", () => {
  it("regression: a cell whose every rule was unmeasured prints the unmeasured count, never 0", () => {
    expect(efficiencySummary({ efficiencyFindings: 0, efficiencyFailed: [], efficiencyMeasured: 0, efficiencyUnmeasured: 4 })).toBe("unmeasured (4 rules)");
  });

  it("prints 0 only when some rule was measured, and the failed ids when any failed", () => {
    expect(efficiencySummary({ efficiencyFindings: 0, efficiencyFailed: [], efficiencyMeasured: 2, efficiencyUnmeasured: 1 })).toBe("0");
    expect(efficiencySummary({ efficiencyFindings: 1, efficiencyFailed: ["efficiency.cardinality-exceeded@route"], efficiencyMeasured: 2, efficiencyUnmeasured: 0 }))
      .toBe("1 (efficiency.cardinality-exceeded@route)");
  });
});

describe("the recorder's noteEfficiency", () => {
  it("puts what the host read back on the run, and nothing when no driver notes it", () => {
    const noted = benchRecorder("cloud", benchPrompt(), () => 0);
    noted.noteEfficiency({ trace: clean, telemetryWrites: 3 });
    expect(noted.finish({ outcomeText: "" })).toMatchObject({ trace: clean, telemetryWrites: 3 });
    const plain = benchRecorder("cloud", benchPrompt(), () => 0).finish({ outcomeText: "" });
    expect(plain).not.toHaveProperty("trace");
    expect(plain).not.toHaveProperty("telemetryWrites");
  });
});

describe("efficiency findings in the report (informational)", () => {
  it("regression: a cell with a finding shows its count and ids on a per-cell line", () => {
    const report = buildReport("replay", [{ run: benchRun({ trace: repeated }), drift: [] }]);
    expect(report.cells[0]!.efficiencyFindings).toBe(1);
    expect(renderMarkdown(report, [], [])).toContain("Efficiency findings (informational) · 1 (efficiency.cardinality-exceeded@route)");
  });

  it("regression: a cell with no trace reports nothing and renders no line", () => {
    const report = buildReport("replay", [{ run: benchRun(), drift: [] }]);
    expect(report.cells[0]).not.toHaveProperty("efficiencyFindings");
    expect(renderMarkdown(report, [], [])).not.toContain("Efficiency findings");
  });
});
