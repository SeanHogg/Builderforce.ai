/** Compare lower-is-better measurements from the same scope. No clock, model or host I/O. */
import { percentile } from "./percentile.js";

/**
 * One measurement side: a single number, or the samples of a noisy measurement (replay timings), which the decision reads
 * by their nearest-rank p50. A sample list is non-empty, at most {@link MAX_IMPROVEMENT_SAMPLES} long, every value finite
 * and nonnegative.
 */
export type ImprovementSample = number | readonly number[];

export interface ImprovementMetric {
  name: string;
  before: ImprovementSample;
  after: ImprovementSample;
  /** Defaults to the before level (its p50 for samples). */
  target?: number;
  /**
   * The caller's PAIRED statistics' verdict on a noisy measurement (a bench timing judged with run-delta's
   * `benchmarkDelta` / `withinNoise`). When present it decides `met` in place of the level comparison: a move within noise
   * is neither a regression nor an improvement (met), and only a significant slowdown is a regression.
   */
  paired?: PairedVerdict;
}

/** What paired statistics concluded about a sampled measurement's movement. */
export type PairedVerdict = "within-noise" | "slower" | "faster";

export const MAX_IMPROVEMENT_SAMPLES = 10_000;

/** A row's result. `samples` and `p95` are present exactly when either side was a sample list (a number side counts as one sample). */
export interface ImprovementResult {
  name: string;
  before: number;
  after: number;
  target: number;
  delta: number;
  met: boolean;
  samples?: { before: number; after: number };
  p95?: { before: number; after: number };
  /** Echoes {@link ImprovementMetric.paired} when the caller supplied it: the verdict `met` was read from. */
  paired?: PairedVerdict;
}

const PAIRED_VERDICTS: ReadonlySet<string> = new Set<PairedVerdict>(["within-noise", "slower", "faster"]);

const valid = (value: unknown) => Number.isFinite(value) && Number(value) >= 0;

/** A side reduced to its decision level (p50) and spread (p95), or null when it is not a valid measurement. */
function levelOf(side: unknown): { p50: number; p95: number; n: number } | null {
  if (Array.isArray(side)) {
    if (side.length === 0 || side.length > MAX_IMPROVEMENT_SAMPLES || !side.every(valid)) return null;
    return { p50: percentile(side, 50), p95: percentile(side, 95), n: side.length };
  }
  return valid(side) ? { p50: side as number, p95: side as number, n: 1 } : null;
}

export function evaluateImprovement(metrics: readonly ImprovementMetric[], remaining: number) {
  if (!Array.isArray(metrics) || metrics.length > 100) throw new Error("Expected up to 100 measurements");
  if (!Number.isSafeInteger(remaining) || remaining < 0) throw new Error("Invalid remaining repair budget");
  const names = new Set<string>();
  const results = metrics.map((metric: ImprovementMetric): ImprovementResult => {
    const { name, before: rawBefore, after: rawAfter, target: rawTarget, paired } = metric ?? {};
    const b = levelOf(rawBefore);
    const a = levelOf(rawAfter);
    const target = rawTarget === undefined ? b?.p50 : rawTarget;
    if (typeof name !== "string" || !name.trim() || names.has(name.trim()) || !b || !a || !valid(target)
      || (paired !== undefined && !PAIRED_VERDICTS.has(paired))) {
      throw new Error("Expected distinct names and finite nonnegative measurements");
    }
    names.add(name.trim());
    const before = b.p50;
    const after = a.p50;
    const met = paired !== undefined ? paired !== "slower" : after <= target! && after <= before;
    const row: ImprovementResult = { name: name.trim(), before, after, target: target!, delta: after - before, met };
    if (Array.isArray(rawBefore) || Array.isArray(rawAfter)) {
      row.samples = { before: b.n, after: a.n };
      row.p95 = { before: b.p95, after: a.p95 };
    }
    if (paired !== undefined) row.paired = paired;
    return row;
  });
  const missed = results.some(m => !m.met);
  const next = !results.length ? "unmeasured" : missed ? (remaining > 0 ? "repair" : "exhausted") : "accept";
  return { next, remaining, results };
}
