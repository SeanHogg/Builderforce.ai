/**
 * The pass/fail targets the harness reports against (roadmap item 30). A target is data,
 * evaluated by ONE function; the specs never compare a number to a threshold themselves.
 */

export type Verdict = 'pass' | 'fail';

export interface Target {
  /** The measurement this target judges (a key of a subject's metrics). */
  metric: string;
  comparator: 'lt' | 'gte';
  threshold: number;
  unit: string;
  description: string;
}

/** A model counts as "~1B" for the targets from this many parameters... */
export const ONE_B_MIN_PARAMS = 0.7e9;
/** ...up to this many. Quantization is whatever the catalog ships; the label is recorded beside the numbers. */
export const ONE_B_MAX_PARAMS = 1.6e9;

export const isOneBClass = (params: number): boolean => params >= ONE_B_MIN_PARAMS && params <= ONE_B_MAX_PARAMS;

export const INFERENCE_TARGETS: readonly Target[] = [
  { metric: 'timeToFirstTokenMs', comparator: 'lt', threshold: 5_000, unit: 'ms', description: 'time to first token < 5 s after load (~1B Q4)' },
  { metric: 'decodeTokensPerSecond', comparator: 'gte', threshold: 5, unit: 'tok/s', description: 'decode >= 5 tok/s (~1B Q4)' },
];

export const targetFor = (metric: string, targets: readonly Target[] = INFERENCE_TARGETS): Target | undefined =>
  targets.find((target) => target.metric === metric);

export function evaluateTarget(target: Target, value: number): Verdict {
  if (!Number.isFinite(value)) return 'fail';
  return (target.comparator === 'lt' ? value < target.threshold : value >= target.threshold) ? 'pass' : 'fail';
}

export const describeTarget = (target: Target): string =>
  `${target.comparator === 'lt' ? '<' : '>='} ${target.threshold} ${target.unit}`;
