import { WORKFLOW_EVENT_PREFIX, workflowMetricOf, type WorkflowMetric, type WorkflowSink } from './workflowMetrics.js';

/**
 * The ONE reader of a run's workflow spans, whatever shape the surface keeps them in (pipeline-bench D6): a live
 * {@link WorkflowSink} (the env host's `events.workflow`, the cloud loop's `workflow`, an on-prem run's event port), and the
 * trace-shaped events a Brain run cell holds (`workflow.stage.<id>.<status>` labels, the metric in `args`). No host persists
 * span rows; spans ride the run's outcome trace and are read live. Every value is validated by {@link workflowMetricOf}, so
 * no surface parses spans its own way.
 */

/** A trace event as a Brain run cell keeps it: the span is its `args`, named by its label. */
export interface WorkflowTraceEventLike { label: string; args?: unknown }

/** The validated spans among trace-shaped events. Gaps between trace timestamps are not spans. */
export function workflowMetricsOfTrace(events: readonly WorkflowTraceEventLike[]): WorkflowMetric[] {
  return events.flatMap((event) => {
    if (event.label !== WORKFLOW_EVENT_PREFIX && !event.label.startsWith(`${WORKFLOW_EVENT_PREFIX}.`)) return [];
    const metric = workflowMetricOf(event.args);
    return metric ? [metric] : [];
  });
}

export interface WorkflowReader extends WorkflowSink {
  workflow(metric: WorkflowMetric): void;
  /** Add the spans a Brain run cell (or any trace) holds. */
  readTrace(events: readonly WorkflowTraceEventLike[]): void;
  /**
   * Every span read so far, once each: a span seen live AND read back from a trace is kept once, and a span's close replaces
   * its opening (`running`) copy. Ordered by when each span opened.
   */
  spans(): WorkflowMetric[];
}

/** A fresh reader: pass it as a surface's sink, and/or feed it a trace the surface kept. */
export function createWorkflowReader(): WorkflowReader {
  const byKey = new Map<string, WorkflowMetric>();
  const add = (metric: WorkflowMetric | null): void => {
    if (!metric) return;
    const key = `${metric.runId ?? ''}:${metric.entryPoint}:${metric.id}`;
    const prior = byKey.get(key);
    if (!prior || prior.status === 'running') byKey.set(key, metric);
  };
  return {
    workflow: (metric) => add(workflowMetricOf(metric)),
    readTrace: (events) => workflowMetricsOfTrace(events).forEach(add),
    spans: () => [...byKey.values()].sort((a, b) => a.startedAt - b.startedAt),
  };
}
