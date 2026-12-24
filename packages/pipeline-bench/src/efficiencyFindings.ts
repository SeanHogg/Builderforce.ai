/**
 * efficiencyFindings — the run-efficiency rules' findings for one cell, read from the trace each repeat delivered (the outcome
 * row's `trace`, or the driver's `BenchRun.trace` for a surface whose row is built outside the run). When the driver counted the
 * telemetry rows the run wrote (`BenchRun.telemetryWrites`), the trace is re-analyzed with that count so the write-amplification
 * rule is measured; otherwise the report the run delivered is used as it stands. INFORMATIONAL, like `standardsFails.ts`: no
 * consistency finding, no budget, no gate, no fingerprint. Pure.
 *
 * A failure is an ERROR-severity finding (as the run's own `run.efficiency_findings` event counts it); the rules the repeats
 * measured and the ones they could not are counted too, so a cell whose every rule was unmeasured never reads as "0 failed".
 */

import { analyzeRunTrace } from "@builderforce/agent-run";
import type { RunOutcomeEfficiency, RunOutcomeTrace } from "@builderforce/learned-routing"; // aliased in this package's tsconfig
import type { BenchRun } from "./contract.js";

/** A cell's efficiency findings: how many distinct error ones, which (`ruleId@location`, first-seen order), and the rule coverage. */
export interface CellEfficiency {
  efficiencyFindings: number;
  efficiencyFailed: string[];
  /** Distinct rules any repeat MEASURED. 0 ⇒ every rule was unmeasured: {@link efficiencyFindings} is then no evidence of a pass. */
  efficiencyMeasured: number;
  /** Distinct rules some repeat could not measure. */
  efficiencyUnmeasured: number;
}

type TracedRun = Pick<BenchRun, "outcomeRow" | "trace" | "telemetryWrites">;

/** The trace one repeat delivered, or undefined when it delivered none. */
export const traceOf = (run: TracedRun): RunOutcomeTrace | undefined => run.outcomeRow?.trace ?? run.trace;

/** One repeat's efficiency report: re-analyzed when the driver counted the run's telemetry writes, else the delivered one. */
export function runEfficiencyOf(run: TracedRun): RunOutcomeEfficiency | undefined {
  const trace = traceOf(run);
  if (!trace) return undefined;
  if (run.telemetryWrites !== undefined) return analyzeRunTrace({ ...trace, telemetryWrites: run.telemetryWrites });
  return run.outcomeRow?.efficiency ?? analyzeRunTrace(trace);
}

const distinct = <T>(values: T[]): T[] => [...new Set(values)];

/**
 * A cell's efficiency line as the report prints it: the failed rules, "0" only when some rule was measured, and the unmeasured
 * count when every rule was (a cell no rule measured never reads as a clean pass).
 */
export function efficiencySummary(c: Partial<CellEfficiency>): string {
  if (c.efficiencyFindings) return `${c.efficiencyFindings} (${(c.efficiencyFailed ?? []).join(", ")})`;
  if (c.efficiencyMeasured === 0) return `unmeasured (${c.efficiencyUnmeasured ?? 0} rules)`;
  return "0";
}

/**
 * Every error finding in ANY repeat (as with waste and standards), each once, in first-seen order. Undefined when no repeat
 * delivered a trace (a host that measures no spans, a record written before the field existed): "not measured" is never 0.
 */
export function cellEfficiency(runs: readonly TracedRun[]): CellEfficiency | undefined {
  const reports = runs.flatMap((run) => {
    const report = runEfficiencyOf(run);
    return report ? [report] : [];
  });
  if (reports.length === 0) return undefined;
  const efficiencyFailed = distinct(reports.flatMap((r) => r.findings.filter((f) => f.severity === "error").map((f) => `${f.ruleId}@${f.location}`)));
  return {
    efficiencyFindings: efficiencyFailed.length,
    efficiencyFailed,
    efficiencyMeasured: distinct(reports.flatMap((r) => r.measured)).length,
    efficiencyUnmeasured: distinct(reports.flatMap((r) => r.unmeasured.map((u) => u.ruleId))).length,
  };
}
