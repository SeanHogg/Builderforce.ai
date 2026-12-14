/**
 * Per-step budgets of the measured perf gate: the WORST value of one event-loop field (p99 or max) across the scenario steps a
 * budget names (`activationMaxStallMs` over `activate`, `scanStepP99Ms` / `scanMaxStallMs` over the explicit scan commands).
 *
 * Pure, so the gate's aggregation is unit-tested without a VS Code host. Missing evidence never passes: a named step that never
 * recorded a row, or recorded a non-finite value, makes the result NaN, which `judgeBudgets` fails.
 */

/** The fields of one measured step this module reads (`test-integration/perfStepLag.ts` `StepLag` satisfies it). */
export interface StepLagSample {
  readonly step: string;
  readonly p99Ms: number;
  readonly maxMs: number;
}

export type StepLagField = "p99Ms" | "maxMs";

/** The largest `field` over every row of the named steps; NaN when a step is absent or any of its values is not finite. */
export function worstStepLag(rows: readonly StepLagSample[], steps: readonly string[], field: StepLagField): number {
  if (steps.length === 0) return Number.NaN;
  let worst = Number.NEGATIVE_INFINITY;
  for (const step of steps) {
    const matching = rows.filter((row) => row.step === step);
    if (matching.length === 0) return Number.NaN;
    for (const row of matching) {
      const value = row[field];
      if (!Number.isFinite(value)) return Number.NaN;
      worst = Math.max(worst, value);
    }
  }
  return worst;
}
