/**
 * The ONE nearest-rank percentile. Lives at the bottom of the package graph so every measurement shares it: the improvement
 * comparison here, agent-run's workflow summaries (`nearestRank`), the pipeline bench's report and run-delta's efficiency
 * and blast-radius bands. Every consumer imports it from `@builderforce/code/measure`.
 */

/** The `p`-th percentile (0..100) of `values` by nearest rank; 0 for no samples. Non-finite samples are ignored. */
export function percentile(values: readonly number[], p: number): number {
  return nearestRank(values.filter(Number.isFinite).sort((a, b) => a - b), p);
}

/** The `p`-th percentile (0..100) of an ALREADY ascending-sorted, all-finite sample by nearest rank; 0 for none. */
export function nearestRank(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.min(100, Math.max(0, p));
  return sorted[Math.max(0, Math.ceil((clamped / 100) * sorted.length) - 1)]!;
}
