import { WORKFLOW_EVENT_PREFIX, summarizeWorkflow, workflowMetricOf, type WorkflowMetric, type WorkflowSummary } from '@builderforce/agent-run';
import type { BrainTraceEvent } from './brainTriage';

/** The validated workflow spans among `events` (the label names a span; its args are checked). Gaps between trace timestamps are not spans. */
export function workflowMetricsIn(events: readonly BrainTraceEvent[]): WorkflowMetric[] {
  return events.flatMap((event) => {
    if (event.label !== WORKFLOW_EVENT_PREFIX && !event.label.startsWith(`${WORKFLOW_EVENT_PREFIX}.`)) return [];
    const metric = workflowMetricOf(event.args);
    return metric ? [metric] : [];
  });
}

/** Read measured spans only. Gaps between trace timestamps are not stage durations. */
export function workflowDiagnostics(events: readonly BrainTraceEvent[]): WorkflowSummary {
  return summarizeWorkflow(workflowMetricsIn(events));
}

/** Technical protocol fields and enum values remain verbatim in exported diagnostics. */
export function formatWorkflowDiagnostics(workflow: WorkflowSummary): string[] {
  const row = (stage: string, s: Omit<WorkflowSummary['stages'][number], 'stage'>): string =>
    `| ${stage} | ${s.status} | ${s.attempts} | ${s.completed} | ${s.failed} | ${s.blocked} | ${s.cancelled} | ${s.running} | ${s.totalMs ?? 'null'} | ${s.maxMs ?? 'null'} | ${s.latestCounters ? JSON.stringify(s.latestCounters) : ''} |`;
  return [
    '', '### `workflow.metrics`', '',
    `\`observedStages=${workflow.observedStages}/${workflow.totalStages}\``, '',
    '| stage | status | attempts | completed | failed | blocked | cancelled | running | totalMs | maxMs | latestCounters |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...workflow.stages.flatMap((s) => [row(s.stage, s), ...(s.operations ?? []).map((op) => row(`${s.stage}.${op.operation}`, op))]),
  ];
}
