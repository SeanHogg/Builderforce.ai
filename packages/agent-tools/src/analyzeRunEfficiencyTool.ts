/**
 * analyze_run_efficiency — the run-delta efficiency rules over a run's workflow trace, as a read-only tool. Deterministic: no model
 * call, no write. With no `trace` it analyzes the CALLING run's own spans so far; with one it analyzes the trace it is handed (a
 * delivered outcome's `trace`, a bench cell's).
 *
 * The analyzer lives in `@builderforce/run-delta`, which depends on this package, so this package cannot import it (a package
 * cycle). The engine binds it instead, through {@link ToolContext.runEfficiency} ({@link RunEfficiencyPort}): agent-run passes
 * one on every registry dispatch (`telemetry/efficiencyTool.ts`). A surface that passes none answers `unavailable`, never a pass.
 *
 * Not in `CORE_TOOLS`: it is registered by the engine that binds the port (agent-run's registry), so a catalog built straight
 * from this package (the cloud's advertised schema list) does not offer a tool it cannot serve. It IS in `REGISTERED_TOOLS`, so
 * the side-effect classifier keeps it `read`. It requires `static-check` (the deterministic-review capability), so a host that
 * advertises whatever its capabilities allow (`schemasFor(caps)`) offers it only where review checks are granted, and the deferred
 * catalog seats it in the `verify` role's core set only.
 *
 * The schema states no span cap: the engine's parse (`compactSpansOf`) cuts a handed trace at its cap and counts the rest dropped.
 */
import { analyzePerformance, performanceSchema, type PerformanceCounters } from "./performance.js";
import { defineTool } from "./tool.js";

/** What the engine binds: run the efficiency rules over `trace` (the calling run's own trace when omitted). */
export interface RunEfficiencyPort {
  counters?(): PerformanceCounters | undefined;
  /** The report as plain JSON (findings, measured, unmeasured), or `undefined` when there is no trace to analyze. Throws on a malformed trace or budgets. */
  analyze(trace?: unknown, budgets?: unknown): Record<string, unknown> | undefined;
}

const count = { type: "integer", minimum: 0 };
const amount = { type: "number", minimum: 0 };

export const analyzeRunEfficiencyTool = defineTool({
  name: "analyze_run_efficiency",
  description: "Use performance for deterministic scaling probes or resource budgets, separately from trace analysis. Check a run's workflow trace for wasted orchestration work: stages or operations repeated more often than their declared scope allows (per run, invocation, step, turn or tool call), operations the workflow registry does not declare, and telemetry write amplification. Deterministic and read-only. Omit `trace` to analyze this run's own spans so far. A rule whose evidence is missing reports unmeasured, never a pass.",
  requires: ["static-check"],
  parameters: {
    type: "object",
    properties: {
      performance: performanceSchema,
      trace: {
        type: "object", required: ["spans"],
        description: "A delivered run trace (an outcome row's `trace`). Omit to analyze the current run.",
        properties: {
          spans: { type: "array", items: {
            type: "object", required: ["stage", "ms", "startedAt", "step"],
            properties: { stage: { type: "string" }, op: { type: "string" }, ms: amount, startedAt: amount, step: count, turn: count, model: { type: "boolean" } },
          } },
          steps: count, stepAttempts: count, turns: count, calls: count, invocations: count, telemetryWrites: count,
        },
      },
      budgets: {
        type: "object",
        description: "Optional thresholds, each a finite non-negative number; without them the budgeted rules report unmeasured.",
        properties: {
          orchestrationP50Ms: amount,
          telemetryWritesPerRun: amount,
          hotspotSelfShare: { type: "object", additionalProperties: amount },
        },
        additionalProperties: false,
      },
    },
  },
  async execute({ trace, budgets, performance }, ctx) {
    const port = ctx.runEfficiency;
    if (!port) return { data: { ok: false, status: "unavailable", error: "This surface does not bind the run efficiency analyzer." }, isError: true };
    let report: Record<string, unknown> | undefined;
    try {
      if (performance !== undefined) {
        if (trace !== undefined || budgets !== undefined) throw new Error("Use performance separately from trace and budgets");
        const result = await analyzePerformance(performance, () => port.counters?.(), ctx.caps.sourceTreeParse);
        return { data: { ok: result.status === "pass", ...result } };
      }
      report = port.analyze(trace, budgets);
    } catch (error) {
      // A malformed trace or budget is the caller's error, answered as one: never analyzed as if it were evidence.
      return { data: { ok: false, status: "invalid", error: error instanceof Error ? error.message : String(error) }, isError: true };
    }
    if (!report) return { data: { ok: false, status: "unmeasured", error: "This run has no workflow trace: its host measures no spans." } };
    return { data: { ok: true, ...report } };
  },
});
