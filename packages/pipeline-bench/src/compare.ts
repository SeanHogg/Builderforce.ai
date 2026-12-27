/**
 * Compare two bench reports (`bench-report.json`) deterministically: no clock, model or I/O. Cells are matched by
 * (promptId, surface); a cell present on one side only is listed as unmatched, never counted as zero. The result is the
 * {@link ImprovementMetric} list `evaluateImprovement` (`@builderforce/code/measure`) decides on — the matched cells' p50 and
 * p95 timings as sample lists paired by cell, and summed turn / call counts — plus each matched stage's per-run samples read
 * through run-delta's paired statistics (`benchmarkDelta`: Wilcoxon signed-rank, Hodges–Lehmann, bootstrap CI), so a reader
 * can tell a stage that moved from one within noise. A timing row with enough pairs ({@link MIN_BENCH_PAIRS}) carries the
 * same statistics' verdict (`paired`), which the decision reads: within noise is met, only a significant slowdown regresses.
 * Fewer pairs cannot clear the bar, so such a row is decided on its p50s. A stage on one side only is listed in
 * `unmatchedStages`. A field a report does not carry (`breaches`, `newFindings`) is UNMEASURED: it is named in
 * `unmeasured`, never read as 0.
 */

import type { ImprovementMetric, PairedVerdict } from "@builderforce/code/measure";
import { benchmarkDelta, DEFAULT_BENCH_THRESHOLD, MIN_BENCH_PAIRS, withinNoise, type MetricDelta } from "@builderforce/agent-tools/run-delta";
import { stageKey } from "./contract.js";
import type { BenchReport, CellReport, Distribution } from "./report.js";

/** A bench report as the CLI writes it: the report plus the verdict fields beside it (absent on older or hand-made files). */
export interface BenchReportFile extends BenchReport {
  breaches?: readonly unknown[];
  newFindings?: readonly unknown[];
}

export interface CellKey {
  promptId: string;
  surface: string;
}

/** One matched stage's before/after per-run samples, paired by run ordinal, through run-delta's benchmark statistics. */
export interface StageEffect extends CellKey {
  stage: string;
  pairs: number;
  /** The before median and the paired-effect-moved after level, in ms; null when no pair was usable. */
  beforeMs: number | null;
  afterMs: number | null;
  significance: MetricDelta["significance"];
  /** True when the change does not clear the reporting bar (p < α and the CI wholly beyond ±5%): treat as no change. */
  withinNoise: boolean;
}

export interface ReportComparison {
  metrics: ImprovementMetric[];
  matched: number;
  unmatched: { before: CellKey[]; after: CellKey[] };
  /** Metrics that could not be measured: no matched cells, or a field one report does not carry. */
  unmeasured: string[];
  stageEffects: StageEffect[];
  /** Stages of a matched cell that could not be paired, with the side that has them (`unsampled`: both have it, without samples). */
  unmatchedStages: UnmatchedStage[];
}

/** A matched cell's stage that is not paired: on one side only, or carried without per-run samples. Never silently dropped. */
export interface UnmatchedStage extends CellKey {
  stage: string;
  side: "before" | "after" | "unsampled";
}

const keyOf = (cell: CellKey): string => `${cell.promptId}\u0000${cell.surface}`;
const cellKey = (cell: CellKey): CellKey => ({ promptId: cell.promptId, surface: cell.surface });

/** Refuse a file that is not a bench report (exit 2 in the CLI), rather than compare nothing as if it were a pass. */
function cellsOf(report: BenchReportFile, side: string): readonly CellReport[] {
  if (!report || typeof report !== "object" || !Array.isArray(report.cells)) throw new Error(`the ${side} file is not a bench report (no cells)`);
  return report.cells;
}

/**
 * A timing row's verdict through run-delta's paired statistics, pairing the matched cells in order. Below
 * {@link MIN_BENCH_PAIRS} pairs the statistics cannot clear the bar at all (every move would read as noise), so the row
 * keeps the level comparison: undefined.
 */
function pairedVerdict(name: string, before: readonly number[], after: readonly number[]): PairedVerdict | undefined {
  if (before.length < MIN_BENCH_PAIRS) return undefined;
  const delta = benchmarkDelta({ id: name, unit: "ms", threshold: DEFAULT_BENCH_THRESHOLD }, { before, after });
  if (delta.before === null || delta.after === null || withinNoise(delta)) return "within-noise";
  return delta.after > delta.before ? "slower" : "faster";
}

function pairedStages(before: CellReport, after: CellReport): { effects: StageEffect[]; unmatched: UnmatchedStage[] } {
  const afterStages = new Map((after.stages ?? []).map((s) => [stageKey(s.stage, s.operation), s]));
  const beforeKeys = new Set((before.stages ?? []).map((s) => stageKey(s.stage, s.operation)));
  const unmatched: UnmatchedStage[] = [...afterStages.keys()].filter((stage) => !beforeKeys.has(stage)).map((stage) => ({ ...cellKey(before), stage, side: "after" }));
  const effects = (before.stages ?? []).flatMap((b): StageEffect[] => {
    const stage = stageKey(b.stage, b.operation);
    const a = afterStages.get(stage);
    const unpaired = !a ? "before" : !Array.isArray(b.samples) || !Array.isArray(a.samples) ? "unsampled" : null;
    if (unpaired || !a) {
      unmatched.push({ ...cellKey(before), stage, side: unpaired ?? "unsampled" });
      return [];
    }
    const delta = benchmarkDelta({ id: `${before.promptId}/${before.surface}/${stage}`, unit: "ms", threshold: DEFAULT_BENCH_THRESHOLD }, { before: b.samples, after: a.samples });
    return [{
      ...cellKey(before), stage,
      pairs: Math.min(b.samples.length, a.samples.length),
      beforeMs: delta.before === null ? null : delta.before * delta.step,
      afterMs: delta.after === null ? null : delta.after * delta.step,
      significance: delta.significance,
      withinNoise: withinNoise(delta),
    }];
  });
  return { effects, unmatched };
}

/** A count both reports carry as an array: its lengths, else unmeasured. */
function countMetric(name: string, before: readonly unknown[] | undefined, after: readonly unknown[] | undefined): ImprovementMetric | null {
  return Array.isArray(before) && Array.isArray(after) ? { name, before: before.length, after: after.length } : null;
}

export function compareReports(before: BenchReportFile, after: BenchReportFile): ReportComparison {
  const beforeCells = cellsOf(before, "before");
  const afterCells = new Map(cellsOf(after, "after").map((c) => [keyOf(c), c]));
  const pairs: [CellReport, CellReport][] = [];
  const unmatchedBefore: CellKey[] = [];
  for (const cell of beforeCells) {
    const match = afterCells.get(keyOf(cell));
    if (match) pairs.push([cell, match]);
    else unmatchedBefore.push(cellKey(cell));
  }
  const matchedKeys = new Set(pairs.map(([b]) => keyOf(b)));
  const unmatchedAfter = [...afterCells.values()].filter((c) => !matchedKeys.has(keyOf(c))).map(cellKey);

  const metrics: ImprovementMetric[] = [];
  const unmeasured: string[] = [];
  const timing = (name: string, read: (cell: CellReport) => Distribution, field: keyof Distribution) => {
    if (!pairs.length) return void unmeasured.push(name);
    const beforeValues = pairs.map(([b]) => read(b)[field]);
    const afterValues = pairs.map(([, a]) => read(a)[field]);
    const paired = pairedVerdict(name, beforeValues, afterValues);
    metrics.push({ name, before: beforeValues, after: afterValues, ...(paired ? { paired } : {}) });
  };
  timing("cell_p50_ms", (c) => c.endToEndMs, "p50");
  timing("cell_p95_ms", (c) => c.endToEndMs, "p95");
  timing("overhead_p50_ms", (c) => c.overheadMs, "p50");
  timing("overhead_p95_ms", (c) => c.overheadMs, "p95");
  const sum = (name: string, read: (cell: CellReport) => number) => {
    if (!pairs.length) return void unmeasured.push(name);
    metrics.push({ name, before: pairs.reduce((n, [b]) => n + read(b), 0), after: pairs.reduce((n, [, a]) => n + read(a), 0) });
  };
  sum("model_turns", (c) => c.modelTurns.p50);
  sum("tool_calls", (c) => c.toolCalls.p50);
  for (const [name, b, a] of [["budget_breaches", before.breaches, after.breaches], ["new_findings", before.newFindings, after.newFindings]] as const) {
    const metric = countMetric(name, b, a);
    if (metric) metrics.push(metric);
    else unmeasured.push(name);
  }
  const stages = pairs.map(([b, a]) => pairedStages(b, a));
  return {
    metrics, matched: pairs.length, unmatched: { before: unmatchedBefore, after: unmatchedAfter }, unmeasured,
    stageEffects: stages.flatMap((s) => s.effects),
    unmatchedStages: stages.flatMap((s) => s.unmatched),
  };
}
