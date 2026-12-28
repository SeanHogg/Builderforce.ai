import { compareSource, isReadOnlyShellCall, isWorkingTreeWriteTool, resolveToolAlias, supportsPerformancePath } from "@builderforce/agent-tools";
import { fnv1a64Hex } from "@builderforce/code/hash";
import { shellCommandOf } from "@builderforce/agent-tools/run-guards";
import type { RunState } from "../../contract.js";
import { runEfficiencyPortOf } from "../../telemetry/efficiencyTool.js";
import type { PolicyContext, PolicyToolCall } from "../hooks.js";
import { candidateToolNames } from "../tools/gateToolNames.js";
import { compareMeasurements, measurementScope, measurements, type Measurements } from "./improvementMetrics.js";
import { checkCommand, resultRecord } from "./specValidation.js";

/** A bounded, replace-on-change checkpoint slice. No source, raw commands or shell output. */
export interface ImprovementState {
  analysis?: "required" | "completed";
  prompted?: boolean;
  failedChecks?: string[];
  baseline?: Measurements;
  changed?: boolean;
  verified?: boolean;
  comparison?: ReturnType<typeof compareMeasurements>;
  findings?: number;
  sourceReview?: string;
}

export const IMPROVEMENT_TOOLS = ["run_command", "read_file", "run_checks", "analyze_run_efficiency", "analyze_codebase", "measure_code_size", "evaluate_improvement"];

const METHOD = [
  "Measured improvement mode. Scope one bottleneck at a time. Preserve behavior, policy, budgets and tests.",
  "Use authorized tools, never estimates as measurements. Read the relevant code. Run analyze_run_efficiency (trace, performance.source, counters and growth limits), analyze_codebase and measure_code_size when offered. Rank hotspots by measured cost and frequency. Investigate complexity, repeated work, memory, startup and output stability. Confirm suspected growth by counting operations at 3+ sizes spanning 10x. Recheck the analyzers themselves when changing them.",
  'Before editing, run an existing benchmark via run_command (foreground, fresh). Use a named bench/perf/measure package script or a node/tsx/python script. Its last stdout line must be BF_METRICS followed by a JSON object of numeric sample arrays, e.g. BF_METRICS {"latencyMs":[12,11,13,11,12],"peakBytes":[4096]}. Never echo or hardcode results.',
  "For existing Node workloads use node scripts/measure-improvement.mjs path/to/bench.mjs when present. Measure end-to-end and phase times separately, cold and warm, allocations/peak memory, output equivalence and repeatability. Start with VSIX and Web for pipeline changes, then other hosts. No paid runs without authorization.",
  "Use at least five timing samples. Keep workload, command, cwd, metrics and sample counts identical. Change one cause, then rerun fresh and run independent tests (run_checks or a test command). Repair regressions within budget. Never change the benchmark to pass.",
  "Report baseline, latest, units, p50/p95, tradeoffs, tests and limitations. Distinguish isolated from end-to-end results. Missing access or evidence is unverified. Do not claim success or publish without authorization.",
].join("\n");

export function improvementBlock(state: RunState): string | null {
  const review = state.improvement;
  if (!review) return null;
  if (!review.baseline) return "Improvement unverified. Run the baseline benchmark and capture BF_METRICS before changing code.";
  if (review.analysis === "required") return "Improvement unverified. Run analyze_run_efficiency with performance.source and path for the target or a measured trace before editing.";
  if (!review.changed) return "Improvement unverified. No implementation change was observed.";
  if (!review.comparison) return "Improvement unverified. Rerun the same benchmark on the latest change.";
  if (!review.comparison.improved) return "Improvement unverified. Repair the regression or lack of a measurable gain, then remeasure.";
  return review.verified && !review.failedChecks?.length ? null : "Improvement unverified. Run a passing independent correctness check after the latest change.";
}

export function improvementSection(state: RunState): string | undefined {
  const review = state.improvement;
  if (!review) return;
  return [METHOD, review.sourceReview,
    review.findings === undefined ? undefined : "Workflow analyzer findings: " + review.findings,
    review.baseline && "Baseline: " + JSON.stringify(review.baseline.samples),
    review.comparison && "Measured comparison: " + JSON.stringify(review.comparison.rows),
    improvementBlock(state) ?? "Measured gain and verification recorded. Report the evidence.",
  ].filter(Boolean).join("\n");
}

function edits(call: PolicyToolCall): boolean {
  return isWorkingTreeWriteTool(resolveToolAlias(call.name)) ||
    candidateToolNames(call.name, call.args).some(n => n === "write_file" || n === "spawn_agent");
}

export function improvementWriteBlock(state: RunState, call: PolicyToolCall) {
  return state.improvement && (!state.improvement.baseline || state.improvement.analysis === "required") && edits(call) ? improvementBlock(state) : null;
}

async function reviewRead(ctx: PolicyContext, data: Record<string, unknown>) {
  const { path, content } = data;
  if (typeof path !== "string" || typeof content !== "string" || data.truncated || content.length > 64000 ||
      !supportsPerformancePath(path) || !ctx.ports.capabilities?.capabilities.has("static-check")) return;
  const report = await compareSource(content, undefined, path, "auto", ctx.ports.capabilities.sourceTreeParse).catch(() => undefined);
  if (!report) return "Static review unavailable.";
  const flags = report.findings.slice(0, 5).map(f => f.rule + " at line " + f.line);
  return "Static review (" + report.status + "): " + flags.join(", ");
}

function recordCheck(review: ImprovementState, call: PolicyToolCall, passed: boolean): ImprovementState {
  const id = fnv1a64Hex(JSON.stringify([call.name, shellCommandOf(call.args), call.args.cwd, call.args.repo]));
  const failed = new Set(review.failedChecks);
  if (passed) failed.delete(id);
  else if (failed.size < 32) failed.add(id);
  else failed.add("overflow");
  return { ...review, verified: passed, failedChecks: [...failed] };
}

type Fields = Record<string, unknown>;

function completeResult(data: Fields) {
  return data.ok !== false && !data.aborted && !data.timedOut && !data.cached && !data.truncated && !data.background;
}

function recordSample(ctx: PolicyContext, review: ImprovementState, sample: Measurements) {
  const findings = runEfficiencyPortOf(ctx.state).analyze()?.findings;
  const measured = Array.isArray(findings) ? findings.length : undefined;
  if (!review.baseline && !review.changed) {
    const offered = ctx.tools.some(t => t.function.name === "analyze_run_efficiency");
    ctx.state.improvement = { ...review, baseline: sample, findings: measured, analysis: review.analysis ?? (offered ? "required" : undefined) };
  } else if (review.baseline && review.changed) {
    ctx.state.improvement = { ...review, comparison: compareMeasurements(review.baseline, sample), findings: measured };
  }
}

function observeCommand(ctx: PolicyContext, review: ImprovementState, call: PolicyToolCall, data: Fields, meta: Fields, ok: boolean) {
  const passed = ok && completeResult(data) && completeResult(meta) && !call.args.background && (data.exitCode ?? meta.exitCode) === 0;
  const sample = passed && measurements(call.args, data, meta);
  if (sample) recordSample(ctx, review, sample);
  else if (review.baseline && measurementScope(call.args, data) === review.baseline.scope) {
    ctx.state.improvement = { ...review, comparison: undefined };
  } else if (checkCommand(shellCommandOf(call.args).trim())) {
    ctx.state.improvement = recordCheck(review, call, passed);
  } else if (review.changed && !isReadOnlyShellCall("run_command", call.args)) {
    ctx.state.improvement = { ...review, comparison: undefined, verified: false };
  }
}

/** Called only on executed, non-cached dispatches. A model message or a tool argument cannot stand in for a result. */
export async function observeImprovement(ctx: PolicyContext, call: PolicyToolCall, value: unknown, details: unknown, ok: boolean) {
  const { state } = ctx;
  const review = state.improvement;
  if (!review) return;
  const data = resultRecord(value), meta = resultRecord(details);
  const name = resolveToolAlias(call.name);
  if (name === "analyze_run_efficiency") {
    if (data.ok === true || data.status === "review" || Array.isArray(data.findings) && data.status !== "unmeasured") {
      state.improvement = { ...review, analysis: "completed" };
    }
    return;
  }
  if ((ok && isWorkingTreeWriteTool(name)) || (Array.isArray(data.changedFiles) && data.changedFiles.length)) {
    state.improvement = { baseline: review.baseline, analysis: review.analysis, changed: true, failedChecks: review.failedChecks, findings: review.findings };
    return;
  }
  if (ok && name === "read_file" && !review.sourceReview) {
    const sourceReview = await reviewRead(ctx, { path: call.args.path, ...data });
    if (sourceReview) state.improvement = { ...review, sourceReview };
    return;
  }
  if (name === "run_checks") {
    state.improvement = recordCheck(review, call, ok && completeResult(data) && data.ran === true && data.ok === true);
    return;
  }
  if (name === "run_command") observeCommand(ctx, review, call, data, meta, ok);
}
