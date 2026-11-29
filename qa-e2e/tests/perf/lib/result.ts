/**
 * The shape every spec records. A metric is either MEASURED (the runs and their median,
 * judged against a target when one applies) or SKIPPED with a reason. There is no third
 * state: an unavailable engine is never a failure and never a made-up number.
 */
import { round, summarize } from './stats';
import { evaluateTarget, type Target, type Verdict } from './targets';

export interface MeasuredMetric {
  status: 'measured';
  unit: string;
  runs: number[];
  median: number;
  min: number;
  max: number;
  target?: { description: string; threshold: number; comparator: Target['comparator']; verdict: Verdict };
}

export interface SkippedMetric {
  status: 'skipped';
  reason: string;
}

export type Metric = MeasuredMetric | SkippedMetric;

export interface GpuInfo {
  available: boolean;
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
  reason?: string;
}

export interface Environment {
  userAgent: string;
  browserVersion: string;
  platform: string;
  deviceMemory: number | null;
  hardwareConcurrency: number;
  gpu: GpuInfo;
  runs: number;
  coldRuns: number;
}

/** One thing measured: an engine+model, a runtime configuration, an index kind. */
export interface SubjectResult {
  subject: string;
  metrics: Record<string, Metric>;
  /** Facts recorded beside the numbers (model label, backend, embedder, ...). */
  notes: Record<string, string | number | boolean>;
}

export type AreaName = 'inference' | 'webcontainer' | 'knowledge';

export interface AreaResult {
  area: AreaName;
  startedAt: string;
  environment: Environment;
  subjects: SubjectResult[];
}

export const skipped = (reason: string): SkippedMetric => ({ status: 'skipped', reason });

/** Runs -> a measured metric, judged against `target` when given. An empty run list is a skip. */
export function measured(unit: string, runs: readonly number[], target?: Target): Metric {
  const finite = runs.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return skipped('no run produced a value');
  const summary = summarize(finite);
  return {
    status: 'measured',
    unit,
    runs: finite.map((value) => round(value, 2)),
    median: round(summary.median, 2),
    min: round(summary.min, 2),
    max: round(summary.max, 2),
    ...(target
      ? { target: { description: target.description, threshold: target.threshold, comparator: target.comparator, verdict: evaluateTarget(target, summary.median) } }
      : {}),
  };
}

export const subject = (name: string, notes: SubjectResult['notes'] = {}): SubjectResult => ({ subject: name, metrics: {}, notes });

/** A subject whose every metric is skipped for one reason (an unavailable engine). */
export function skippedSubject(name: string, metricNames: readonly string[], reason: string, notes: SubjectResult['notes'] = {}): SubjectResult {
  return { subject: name, metrics: Object.fromEntries(metricNames.map((metric) => [metric, skipped(reason)])), notes };
}
