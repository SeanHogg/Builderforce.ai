/**
 * A run's workflow stage spans as the run cell keeps them (`pushWorkflowSpan`) — the ONE place a
 * `WorkflowMetric` becomes the trace-shaped event every reader keys on (`workflowDiagnostics.ts`,
 * `diagnostics/executionPath.ts`).
 *
 * Two writers share it: the run's own event sink (`run/eventSink.ts`, the kernel's stages) and a
 * HOST that measures work around the run — its setup before `startRun`, the gated start's journal and
 * change set, a local agent's engine turn — through {@link runWorkflowSink}. Both land in the SAME cell,
 * keyed by the run key, so the host relays them to the panel with the trace and one report reads them.
 */

import { workflowEventLabel, type WorkflowMetric, type WorkflowSink } from '@builderforce/agent-run';
import type { BrainTraceEvent } from '../brainTriage';
import { getCell, pushWorkflowSpan } from './runCells';
import { brainDispatchLineage } from '../runLineage';
import type { BrainRunRequest, RunKey } from './runTypes';

/** Host spans surround the kernel, including turns answered before the kernel opens. */
export function brainWorkflowScope(runId: string | undefined, req: BrainRunRequest) {
  return { runId, entryPoint: req.entryPoint, step: 0, ...brainDispatchLineage(req.lineage ?? req.childLineage) };
}

/** The span as a trace-shaped event. Merging keys on category/label/timestamp, so the label carries the span id and its phase. */
export function workflowSpanEvent(metric: WorkflowMetric): BrainTraceEvent {
  return {
    ts: new Date(metric.endedAt ?? metric.startedAt).toISOString(),
    category: 'message',
    label: workflowEventLabel(metric),
    args: metric,
    ...(metric.durationMs !== undefined ? { durationMs: metric.durationMs } : {}),
  };
}

/**
 * A workflow sink over a run KEY's cell, for work a host measures outside the run's own sink — before
 * the run opens (the cell is opened here when it has none yet) or for an executor that is not the
 * kernel. Read at each span, so an evicted-and-rebuilt cell is written, never a stale one.
 */
export function runWorkflowSink(key: RunKey): WorkflowSink {
  return { workflow: (metric) => pushWorkflowSpan(getCell(key), workflowSpanEvent(metric)) };
}
