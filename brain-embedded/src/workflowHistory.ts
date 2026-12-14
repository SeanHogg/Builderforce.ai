import { workflowMetricOf, type WorkflowMetric } from '@builderforce/agent-run';
import type { BrainTraceEvent } from './brainTraceEvent';
import { workflowSpanEvent } from './runStore/runWorkflow';
import type { BrainMessage } from './types';
import { workflowMetricsIn } from './workflowDiagnostics';

/** A single diagnostic row per execution. Tool rows stay out of the model transcript. */
export function workflowHistoryRow(runId: string, events: readonly BrainTraceEvent[]) {
  const spans = workflowMetricsIn(events).filter(metric => metric.runId === runId && metric.status !== 'running');
  return workflowMetricRow(runId, spans);
}

export function workflowMetricRow(runId: string, spans: readonly WorkflowMetric[]) {
  return spans.length ? { role: 'tool' as const, content: '', metadata: JSON.stringify({ kind: 'workflow', runId, spans }) } : null;
}

/** Live frames overlap durable history while the panel stays open. Keep each phase once. */
export function workflowWithHistory(messages: readonly Pick<BrainMessage, 'role' | 'metadata'>[], live: readonly BrainTraceEvent[]): BrainTraceEvent[] {
  const events = new Map<string, BrainTraceEvent>();
  const add = (event: BrainTraceEvent) => events.set(event.label + '/' + event.ts, event);
  for (const row of messages) {
    if (row.role !== 'tool' || !row.metadata) continue;
    try {
      const metadata = JSON.parse(row.metadata);
      if (metadata?.kind !== 'workflow' || !Array.isArray(metadata.spans)) continue;
      for (const value of metadata.spans) {
        const metric = workflowMetricOf(value);
        if (metric && metric.runId === metadata.runId) add(workflowSpanEvent(metric));
      }
    } catch {
      // Older tools may have written plain text metadata. Skip that row and inspect the next.
      continue;
    }
  }
  live.forEach(add);
  return [...events.values()];
}
