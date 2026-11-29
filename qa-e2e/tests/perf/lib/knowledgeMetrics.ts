/**
 * Knowledge-memory runs -> metrics. Each run yields one p50 and one p95 per latency
 * series; the reported value is the MEDIAN of those across the runs.
 */
import { percentile } from './stats';
import { measured, type Metric } from './result';
import type { KnowledgeRunResult } from './pageApi';

export const KNOWLEDGE_METRICS = ['embedLatencyP50Ms', 'embedLatencyP95Ms', 'retrieveP50Ms', 'retrieveP95Ms'] as const;

export function knowledgeMetrics(runs: readonly KnowledgeRunResult[]): Record<string, Metric> {
  const series = (pick: (run: KnowledgeRunResult) => number[], p: number): number[] =>
    runs.filter((run) => pick(run).length > 0).map((run) => percentile(pick(run), p));
  return {
    embedLatencyP50Ms: measured('ms', series((run) => run.embedMs, 50)),
    embedLatencyP95Ms: measured('ms', series((run) => run.embedMs, 95)),
    retrieveP50Ms: measured('ms', series((run) => run.retrieveMs, 50)),
    retrieveP95Ms: measured('ms', series((run) => run.retrieveMs, 95)),
  };
}
