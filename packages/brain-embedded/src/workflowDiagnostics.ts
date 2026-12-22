import { summarizeWorkflow, workflowMetricsOfTrace, type WorkflowMetric, type WorkflowSummary } from '@builderforce/agent-run';
import type { BrainTraceEvent } from './brainTriage';

/** The validated workflow spans among `events` (the label names a span; its args are checked): the ONE trace reader, `workflowReader.ts`. */
export function workflowMetricsIn(events: readonly BrainTraceEvent[]): WorkflowMetric[] {
  return workflowMetricsOfTrace(events);
}

/** Read measured spans only. Gaps between trace timestamps are not stage durations. */
export function workflowDiagnostics(events: readonly BrainTraceEvent[]): WorkflowSummary {
  return summarizeWorkflow(workflowMetricsIn(events));
}

/** Technical protocol fields and enum values remain verbatim in exported diagnostics. */
export function formatWorkflowDiagnostics(workflow: WorkflowSummary): string[] {
  const row = (stage: string, s: Omit<WorkflowSummary['stages'][number], 'stage'>): string =>
    `| ${stage} | ${s.status} | ${s.attempts} | ${s.completed} | ${s.failed} | ${s.blocked} | ${s.cancelled} | ${s.running} | ${s.totalMs ?? 'null'} | ${s.maxMs ?? 'null'} | ${s.timedAttempts ?? 0} | ${s.p50Ms ?? 'null'} | ${s.p95Ms ?? 'null'} | ${s.latestCounters ? JSON.stringify(s.latestCounters) : ''} |`;
  return [
    '', '### `workflow.metrics`', '',
    `\`observedStages=${workflow.observedStages}/${workflow.totalStages}\``, '',
    '| stage | status | attempts | completed | failed | blocked | cancelled | running | totalMs | maxMs | timedAttempts | p50Ms | p95Ms | latestCounters |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    ...workflow.stages.flatMap((s) => [row(s.stage, s), ...(s.operations ?? []).map((op) => row(`${s.stage}.${op.operation}`, op))]),
  ];
}
