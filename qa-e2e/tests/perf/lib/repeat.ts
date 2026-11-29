/**
 * Run a measurement N times; the first failure ends the series. What succeeded before it
 * is kept (and the failure's message returned), so a flaky run does not discard the
 * numbers already taken, and an unavailable feature reads as a reason, not a throw.
 */
import { measured, skipped, type Metric } from './result';
import type { Target } from './targets';

export interface Series<T> {
  results: T[];
  /** The message of the failure that ended the series, if one did. */
  error?: string;
}

export async function repeat<T>(times: number, run: (index: number) => Promise<T>): Promise<Series<T>> {
  const results: T[] = [];
  for (let index = 0; index < times; index += 1) {
    try {
      results.push(await run(index));
    } catch (error) {
      return { results, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return { results };
}

/** One metric from a series: measured when any run produced a value, else skipped with why. */
export function metricOf<T>(series: Series<T>, unit: string, pick: (result: T) => number | null | undefined, options: { target?: Target; whenMissing?: string } = {}): Metric {
  const values = series.results.map(pick).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (values.length > 0) return measured(unit, values, options.target);
  return skipped(series.error ?? options.whenMissing ?? 'the engine did not report this value');
}
