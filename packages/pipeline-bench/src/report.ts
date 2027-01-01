/**
 * Per-stage aggregation (spec §7 "Reported per prompt × surface × mode"): p50/p95 ms per stage and per operation over the
 * repeats, and the whole-run metrics of §2 (end to end, pipeline overhead, first token, model turns, tokens per turn, cache
 * share, waste, request drift, Stop latency). Pure: the CLI renders it (`reportMarkdown.ts`) and writes the JSON.
 */

import { WORKFLOW_STAGES, summarizeComputeUse, workflowAttempts, type ComputeUseSummary, type WorkflowMetric, type WorkflowOperation, type WorkflowStage } from "@builderforce/agent-run";
import { stageKey, type BenchMode, type BenchRun, type FirstTokenSource, type RequestDrift, type StageSample } from "./contract.js";
import { answeredBy, isDeterministicFinishSpan, orderedSpans, totalTurns } from "./fingerprint.js";
import { cellStandardsFails } from "./standardsFails.js";
import { cellEfficiency } from "./efficiencyFindings.js";
import { percentile } from "@builderforce/code/measure";
import type { MachineSpeed } from "./machineSpeed.js";
import type { StopOutcome } from "./stopTrigger.js";

/** One run as the CLI collected it: the driver's run, the model's request drift and, for a `stop` prompt, what the Stop saw. */
export interface BenchRecord {
  run: BenchRun;
  drift: readonly RequestDrift[];
  stop?: StopOutcome;
}

export interface Distribution { p50: number; p95: number }

/** The first-token distribution of the repeats stamped on one clock. */
export interface FirstTokenClock { source?: FirstTokenSource; ms: Distribution }

export interface WasteCounters {
  reReads: number;
  retries: number;
  abortedTurns: number;
  compactions: number;
  fallbacks: number;
  guardBlocks: number;
}

interface TimedDispatch { step: number; tool: string; ms: number }

export interface CellReport {
  promptId: string;
  surface: string;
  repeats: number;
  /** In input order. Pair a slow repeat with its actual dispatch steps without recording arguments or content. */
  repeatTimings?: Array<{
    endToEndMs: number;
    firstTokenMs?: number;
    firstTokenSource?: FirstTokenSource;
    modelTurns: number;
    dispatches: TimedDispatch[];
  }>;
  stages: StageSample[];
  /** Milliseconds per observed call across repeats. Unlabelled spans only contribute to stage totals. */
  dispatchByTool?: Array<Distribution & { tool: string; calls: number; totalMs: number }>;
  endToEndMs: Distribution;
  overheadMs: Distribution;
  /** First-token p50/p95, only when every repeat that stamped one did so on the same clock (never pooled across clocks). */
  firstTokenMs?: Distribution;
  /** First-token p50/p95 per clock (`stream` delta or `completion` end), in first-seen order; a group with no source is unlabelled. */
  firstTokenBySource?: FirstTokenClock[];
  modelTurns: Distribution;
  /** Observed skipped final calls on a verified close-out. A close-out attempt alone is insufficient. */
  finishTurnsAvoided?: Distribution;
  turnsByRole: Record<string, number>;
  answeredWithoutModel: boolean;
  promptTokensPerTurn: Distribution;
  promptBytesPerTurn?: Distribution;
  cacheReadShare: number;
  /** Completed catalog builds only. Untagged hosts contribute neither hits nor misses. */
  catalogCache?: { hits: number; misses: number; hitMs?: Distribution; missMs?: Distribution };
  toolCalls: Distribution;
  /** Per run, the max over repeats (a waste event in any repeat is reported). */
  waste: WasteCounters;
  userStopMs?: Distribution;
  /** Turns whose masked request hash changed from the recorded one; turns with no recorded hash. */
  drift: { changed: number; unrecorded: number };
  /** Current repeats against the first run. Historical cassette coverage is independent. */
  repeatChecks?: ReturnType<typeof compareRepeats>;
  /** Informational (D8 §2.5): how many engineering standards failed in any repeat's ledger; absent when no repeat carried one. */
  standardsFails?: number;
  /** The ids behind {@link standardsFails}, first-seen order; present exactly when it is. */
  standardsFailed?: string[];
  /** Informational: distinct ERROR run-efficiency findings in any repeat's trace (`efficiencyFindings.ts`); absent when no repeat delivered one. */
  efficiencyFindings?: number;
  /** The `ruleId@location` behind {@link efficiencyFindings}, first-seen order; present exactly when it is. */
  efficiencyFailed?: string[];
  /** Distinct efficiency rules any repeat measured; 0 ⇒ every rule was unmeasured. Present exactly when {@link efficiencyFindings} is. */
  efficiencyMeasured?: number;
  /** Distinct efficiency rules some repeat could not measure. Present exactly when {@link efficiencyFindings} is. */
  efficiencyUnmeasured?: number;
  /**
   * On-device compute use of the cell's model requests (§7 criterion 7): each field's p50 over the requests that reported it,
   * `unmeasured` when none did. A replay cell runs no inference, so every field is `unmeasured` (never 0). Absent only on a
   * report written before this field existed.
   */
  compute?: ComputeUseSummary;
  errors: string[];
}

export interface BenchReport {
  schemaVersion: 1;
  mode: BenchMode;
  cells: CellReport[];
  /** The machine the run was measured on (`machineSpeed.ts`); absent when it was not measured, and on a report written before this field. */
  machine?: MachineSpeed;
}

export const dist = (values: readonly number[]): Distribution => ({ p50: percentile(values, 50), p95: percentile(values, 95) });

/** Sum of span durations per stage (spans without an operation) and per operation, for one run. */
export function stageTotals(metrics: readonly WorkflowMetric[]): Map<string, { stage: WorkflowStage; operation?: WorkflowOperation; ms: number }> {
  const totals = new Map<string, { stage: WorkflowStage; operation?: WorkflowOperation; ms: number }>();
  for (const m of orderedSpans(metrics.filter((x) => x.status !== "running"))) {
    const key = stageKey(m.stage, m.operation);
    const prior = totals.get(key) ?? { stage: m.stage, ...(m.operation ? { operation: m.operation } : {}), ms: 0 };
    prior.ms += m.durationMs ?? 0;
    totals.set(key, prior);
  }
  return totals;
}

/**
 * p50/p95 per stage and per operation across runs, in pipeline order (stages first, then each stage's operations). The per-turn
 * and per-call p50s (what `per` budgets gate on) are taken over each run's OWN ratio (its stage total over its own model turns /
 * tool calls), never a p50 divided by a p50.
 */
export function stageSamples(runs: readonly BenchRun[]): StageSample[] {
  const byKey = new Map<string, StageSample & { turnRatios: number[]; callRatios: number[] }>();
  for (const run of runs) {
    const turns = Math.max(1, totalTurns(run.modelTurns));
    const calls = Math.max(1, run.toolCalls.length);
    for (const [key, total] of stageTotals(run.workflow)) {
      const sample = byKey.get(key) ?? { stage: total.stage, ...(total.operation ? { operation: total.operation } : {}), samples: [], p50: 0, p95: 0, perTurnP50: 0, perCallP50: 0, turnRatios: [], callRatios: [] };
      sample.samples.push(total.ms);
      sample.turnRatios.push(total.ms / turns);
      sample.callRatios.push(total.ms / calls);
      byKey.set(key, sample);
    }
  }
  const order = (s: StageSample) => WORKFLOW_STAGES.indexOf(s.stage) * 2 + (s.operation ? 1 : 0);
  return [...byKey.values()]
    .map(({ turnRatios, callRatios, ...s }): StageSample => ({ ...s, ...dist(s.samples), perTurnP50: percentile(turnRatios, 50), perCallP50: percentile(callRatios, 50) }))
    .sort((a, b) => order(a) - order(b) || (a.operation ?? "").localeCompare(b.operation ?? ""));
}

export function dispatchByTool(runs: readonly BenchRun[]) {
  return summarizeDispatch(runs);
}

function summarizeDispatch(runs: readonly BenchRun[], timings?: CellReport["repeatTimings"]) {
  const samples = new Map<string, number[]>();
  for (const [i, run] of runs.entries()) for (const m of run.workflow) {
    if (m.stage !== "dispatch" || m.operation || m.status === "running" || !m.tool
      || m.durationMs === undefined || !Number.isFinite(m.durationMs) || m.durationMs < 0) continue;
    timings?.[i]?.dispatches.push({ step: m.step, tool: m.tool, ms: m.durationMs });
    const values = samples.get(m.tool);
    if (values) values.push(m.durationMs);
    else samples.set(m.tool, [m.durationMs]);
  }
  return Array.from(samples, ([tool, values]) => ({
    tool, calls: values.length, totalMs: values.reduce((a, b) => a + b, 0), ...dist(values),
  })).sort((a, b) => b.totalMs - a.totalMs || a.tool.localeCompare(b.tool));
}

export function wasteOf(run: BenchRun): WasteCounters {
  const row = run.outcomeRow;
  return {
    reReads: (row?.coveredReadStubs ?? 0) + (row?.shellFileReads ?? 0),
    retries: row?.stallRecoveries ?? 0,
    abortedTurns: run.workflow.filter((m) => m.stage === "kernel" && m.status === "cancelled").length,
    compactions: row?.compactions ?? 0,
    fallbacks: (row?.escalations ?? 0) + (row?.degraded ? 1 : 0),
    guardBlocks: run.toolCalls.filter((c) => c.blocked).length,
  };
}

const maxWaste = (all: readonly WasteCounters[]): WasteCounters => {
  const keys = ["reReads", "retries", "abortedTurns", "compactions", "fallbacks", "guardBlocks"] as const;
  return Object.fromEntries(keys.map((k) => [k, Math.max(0, ...all.map((w) => w[k]))])) as unknown as WasteCounters;
};

/** First-token times grouped by the clock that stamped them, in first-seen order: `stream` and `completion` are never pooled. */
function firstTokenClocks(runs: readonly BenchRun[]): FirstTokenClock[] {
  const bySource = new Map<FirstTokenSource | undefined, number[]>();
  for (const r of runs) if (r.firstTokenMs !== undefined) bySource.set(r.firstTokenSource, [...(bySource.get(r.firstTokenSource) ?? []), r.firstTokenMs]);
  return [...bySource].map(([source, values]) => ({ ...(source ? { source } : {}), ms: dist(values) }));
}

function catalogCache(runs: readonly BenchRun[]): Pick<CellReport, "catalogCache"> {
  const hits: number[] = [];
  const misses: number[] = [];
  for (const run of runs) for (const span of run.workflow) {
    if (span.operation !== "host_tool_catalog" || span.status !== "completed" || span.durationMs === undefined) continue;
    if (span.counters?.cacheHit === 1) hits.push(span.durationMs);
    if (span.counters?.cacheHit === 0) misses.push(span.durationMs);
  }
  if (!hits.length && !misses.length) return {};
  return { catalogCache: {
    hits: hits.length, misses: misses.length,
    ...(hits.length ? { hitMs: dist(hits) } : {}),
    ...(misses.length ? { missMs: dist(misses) } : {}),
  } };
}

/** Each repeat's spans once (a live and a durable copy of one span count once), streamed into the ONE compute summary. */
function* attemptsOf(runs: readonly BenchRun[]): Generator<WorkflowMetric> {
  for (const run of runs) yield* workflowAttempts(run.workflow);
}

/** The cell's compute use: one pass over its repeats' spans (`summarizeComputeUse`). */
export function cellCompute(runs: readonly BenchRun[]): ComputeUseSummary {
  return summarizeComputeUse(attemptsOf(runs));
}

/** One (prompt, surface)'s report over its repeats. */
export function cellReport(records: readonly BenchRecord[]): CellReport {
  const runs = records.map((r) => r.run);
  const first = runs[0]!;
  const turns = runs.map((r) => totalTurns(r.modelTurns));
  const repeatTimings = runs.map(({ endToEndMs, firstTokenMs, firstTokenSource }, i) => ({
    endToEndMs, firstTokenMs, firstTokenSource, modelTurns: turns[i]!,
    dispatches: [] as TimedDispatch[],
  }));
  const clocks = firstTokenClocks(runs);
  // The verified reply's decision carries the turn it saved (`verified_reply`); a trace recorded before it was named reads `close_out`.
  const saved = runs.map(run => orderedSpans(run.workflow.filter(m => m.status === "completed" && isDeterministicFinishSpan(m.operation)))
    .reduce((n, m) => n + (m.counters?.modelTurnsAvoided ?? 0), 0));
  const promptBytes = runs.flatMap((r) => (r.turns ?? []).flatMap((t) => (t.promptBytes !== undefined ? [t.promptBytes] : [])));
  const stops = runs.flatMap(run => {
    // Prefer the host's tree-aware clock. Count at most one sample per run.
    const host = run.workflow.find(m => m.operation === "user_stop" && m.durationMs !== undefined);
    const ms = host?.durationMs ?? run.stopToSettleMs;
    return ms === undefined ? [] : [ms];
  });
  const input = runs.reduce((sum, r) => sum + r.usage.inputTokens, 0);
  const cacheRead = runs.reduce((sum, r) => sum + r.usage.cacheReadTokens, 0);
  const drift = records.flatMap((r) => r.drift);
  return {
    promptId: first.promptId,
    surface: first.surface,
    repeats: runs.length,
    stages: stageSamples(runs),
    repeatTimings,
    dispatchByTool: summarizeDispatch(runs, repeatTimings),
    ...(records.length > 1 ? { repeatChecks: compareRepeats(records) } : {}),
    ...catalogCache(runs),
    endToEndMs: dist(runs.map((r) => r.endToEndMs)),
    overheadMs: dist(runs.map((r) => Math.max(0, r.endToEndMs - (r.modelMs ?? 0)))),
    ...(clocks.length === 1 ? { firstTokenMs: clocks[0]!.ms } : {}),
    ...(clocks.some((c) => c.source) ? { firstTokenBySource: clocks } : {}),
    modelTurns: dist(turns),
    ...(saved.some(Boolean) ? { finishTurnsAvoided: dist(saved) } : {}),
    turnsByRole: { ...first.modelTurns },
    answeredWithoutModel: runs.every((r) => answeredBy(r) !== "kernel"),
    promptTokensPerTurn: dist(runs.map((r, i) => (turns[i]! > 0 ? r.usage.inputTokens / turns[i]! : 0))),
    ...(promptBytes.length ? { promptBytesPerTurn: dist(promptBytes) } : {}),
    cacheReadShare: input > 0 ? cacheRead / input : 0,
    toolCalls: dist(runs.map((r) => r.toolCalls.length)),
    waste: maxWaste(runs.map(wasteOf)),
    ...(stops.length ? { userStopMs: dist(stops) } : {}),
    drift: {
      changed: drift.filter((d) => d.recorded !== undefined && d.recorded !== d.hash).length,
      unrecorded: drift.filter((d) => d.recorded === undefined).length,
    },
    ...cellStandardsFails(runs),
    ...cellEfficiency(runs),
    compute: cellCompute(runs),
    errors: runs.flatMap((r) => (r.error ? [r.error] : [])),
  };
}

/** Compare by lane and ordinal so interleaved children do not manufacture drift.
 * Only counts enter the report, never answer text, request bodies or hashes. */
function compareRepeats(records: readonly BenchRecord[]) {
  const first = records[0]!;
  const reference = new Map(first.drift.map(d => [d.turn, d.hash]));
  let requestDifferences = 0, answerDifferences = 0, verificationDifferences = 0;
  let requests = false, verified = false;
  for (let i = 1; i < records.length; i++) {
    const { run, drift } = records[i]!;
    requests ||= first.drift.length > 0 || drift.length > 0;
    verified ||= first.run.verified !== undefined || run.verified !== undefined;
    if (drift.length !== reference.size || drift.some(d => reference.get(d.turn) !== d.hash) || new Set(drift.map(d => d.turn)).size !== reference.size) requestDifferences++;
    if (run.outcomeText !== first.run.outcomeText) answerDifferences++;
    if (run.verified !== first.run.verified) verificationDifferences++;
  }
  return {
    comparisons: records.length - 1, answerDifferences,
    ...(requests ? { requestDifferences } : {}),
    ...(verified ? { verificationDifferences } : {}),
  };
}

/** Records grouped by (prompt, surface): one cell each, its repeats in the order they were read. */
export function recordCells(records: readonly BenchRecord[]): BenchRecord[][] {
  const groups = new Map<string, BenchRecord[]>();
  for (const record of records) {
    const key = `${record.run.promptId}\u0000${record.run.surface}`;
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups.values()];
}

/** Group every record by (prompt, surface) and report each group. */
export function buildReport(mode: BenchMode, records: readonly BenchRecord[]): BenchReport {
  return { schemaVersion: 1, mode, cells: recordCells(records).map(cellReport) };
}
