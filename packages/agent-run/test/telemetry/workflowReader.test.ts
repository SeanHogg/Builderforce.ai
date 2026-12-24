import { describe, expect, it } from 'vitest';
import { beginWorkflowStage, workflowEventLabel, type WorkflowMetric } from '../../src/telemetry/workflowMetrics.js';
import { createWorkflowReader, workflowMetricsOfTrace } from '../../src/telemetry/workflowReader.js';

const scope = { runId: 'run-1', entryPoint: 'vscode', step: 0 };

/** One opened-and-closed span, as a surface's sink is told it. */
function span(stage: WorkflowMetric['stage'], at: number): WorkflowMetric[] {
  const told: WorkflowMetric[] = [];
  let clock = at;
  beginWorkflowStage({ workflow: (m) => { told.push(m); } }, scope, stage, () => clock++)('completed');
  return told;
}

describe('the one workflow reader', () => {
  it('keeps a live span once, its close replacing its opening', () => {
    const reader = createWorkflowReader();
    span('surface', 10).forEach((m) => reader.workflow(m));
    expect(reader.spans()).toEqual([expect.objectContaining({ stage: 'surface', status: 'completed', durationMs: 1 })]);
  });

  it('reads a run cell trace by its label and ignores other events', () => {
    const [opened, closed] = span('kernel', 20);
    const trace = [
      { label: 'tool.called', args: closed },
      { label: workflowEventLabel(opened!), args: opened },
      { label: workflowEventLabel(closed!), args: closed },
    ];
    expect(workflowMetricsOfTrace(trace)).toHaveLength(2);
    const reader = createWorkflowReader();
    reader.readTrace(trace);
    expect(reader.spans()).toEqual([expect.objectContaining({ stage: 'kernel', status: 'completed' })]);
  });

  it('regression: a late opening copy (read back from a store after the close was seen live) never reopens the span', () => {
    const reader = createWorkflowReader();
    const [opened, closed] = span('kernel', 60);
    reader.workflow(closed!);
    reader.workflow(opened!);
    expect(reader.spans()).toEqual([expect.objectContaining({ stage: 'kernel', status: 'completed' })]);
  });

  it('regression: one span id in two runs is two spans, never merged', () => {
    const reader = createWorkflowReader();
    const closed = span('surface', 70)[1]!;
    reader.workflow(closed);
    reader.workflow({ ...closed, runId: 'run-2', startedAt: closed.startedAt + 1 });
    expect(reader.spans().map((m) => m.runId)).toEqual(['run-1', 'run-2']);
  });

  it('regression: only the workflow label itself or its dotted children are spans, not a label that merely starts with it', () => {
    const closed = span('kernel', 80)[1]!;
    const label = workflowEventLabel(closed);
    const prefix = label.split('.')[0]!;
    expect(workflowMetricsOfTrace([{ label: `${prefix}x.${label.slice(prefix.length + 1)}`, args: closed }])).toEqual([]);
    expect(workflowMetricsOfTrace([{ label, args: closed }])).toHaveLength(1);
  });

  it('drops a value that is not a valid span', () => {
    const reader = createWorkflowReader();
    reader.workflow({ stage: 'kernel' } as unknown as WorkflowMetric);
    reader.readTrace([{ label: 'workflow.stage.x.completed', args: { nope: true } }]);
    expect(reader.spans()).toEqual([]);
  });
});
