/**
 * Nearest-rank percentile, the one the bench reports p50/p95 with. No shared exported percentile exists in `packages/`
 * (`run-policy`'s `p50` is a median only, `run-delta`'s is private), so the bench owns this one. Pure.
 */

/** The `p`-th percentile (0..100) of `values` by nearest rank; 0 for no samples. Non-finite samples are ignored. */
export function percentile(values: readonly number[], p: number): number {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const clamped = Math.min(100, Math.max(0, p));
  return sorted[Math.max(0, Math.ceil((clamped / 100) * sorted.length) - 1)]!;
}
