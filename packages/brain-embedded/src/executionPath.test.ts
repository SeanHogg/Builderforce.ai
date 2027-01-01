import { describe, expect, it } from 'vitest';
import type { WorkflowMetric } from '@builderforce/agent-run';
import { executionPathOf, formatExecutionPath, formatExecutionPathLine, formatHopMs, formatTotalMs } from './executionPath';
import { workflowHistoryRow, workflowWithHistory } from './workflowHistory';
import { workflowSpanEvent } from './runStore/runWorkflow';

let seq = 0;
/** One finished span (its opening metric too, as the cell keeps both). */
function span(fields: Partial<WorkflowMetric> & Pick<WorkflowMetric, 'stage' | 'startedAt'>, durationMs = 10) {
  const id = `${fields.startedAt}:${++seq}`;
  const opened: WorkflowMetric = { schemaVersion: 1, id, entryPoint: 'vscode', step: 0, ...fields, status: 'running' };
  const closed: WorkflowMetric = { ...opened, status: fields.status && fields.status !== 'running' ? fields.status : 'completed', endedAt: fields.startedAt + durationMs, durationMs };
  return [workflowSpanEvent(opened), workflowSpanEvent(closed)];
}

describe('executionPathOf', () => {
  it('regression: a reopened chat recovers the same execution path without double counting a live frame', () => {
    const live = span({ runId: 'r1', stage: 'surface', operation: 'host_grounding', startedAt: 0 });
    const row = workflowHistoryRow('r1', live)!;
    expect(executionPathOf(workflowWithHistory([row], []))).toEqual(executionPathOf(live));
    expect(executionPathOf(workflowWithHistory([row], live))).toEqual(executionPathOf(live));
  });

  it('is null when nothing was measured', () => {
    expect(executionPathOf([{ ts: new Date(0).toISOString(), category: 'message', label: 'turn.started' }])).toBeNull();
  });

  it('collapses repeated hops in first-seen order with their count and summed time, defaulting the executor to the kernel', () => {
    const events = [
      ...span({ runId: 'r1', stage: 'surface', operation: 'host_grounding', startedAt: 0 }, 5),
      ...span({ runId: 'r1', stage: 'kernel', operation: 'model_request', startedAt: 10 }, 100),
      ...span({ runId: 'r1', stage: 'dispatch', operation: 'governance_check', startedAt: 120 }, 2),
      ...span({ runId: 'r1', stage: 'kernel', operation: 'model_request', startedAt: 130 }, 200),
    ];
    const report = executionPathOf(events)!;
    expect(report.latest.executor).toBe('kernel');
    expect(report.latest.hops.map((h) => [h.operation, h.count, h.totalMs])).toEqual([
      ['host_grounding', 1, 5],
      ['model_request', 2, 300],
      ['governance_check', 1, 2],
    ]);
    expect(report.latest.totalMs).toBe(330);
  });

  it('groups timed parent calls once, excluding preflight, earlier runs and concurrent children from tool totals', () => {
    const wait = { stage: 'dispatch' as const, tool: 'wait_agents', runId: 'root', startedAt: 10 };
    const events = [
      ...span({ ...wait, runId: 'old', startedAt: 1 }, 400),
      ...span(wait, 100),
      ...span({ ...wait, startedAt: 110, status: 'failed' }, 200),
      ...span({ ...wait, startedAt: 111, operation: 'platform_preflight' }, 2),
      ...span({ ...wait, runId: 'child', parentRunId: 'root' }, 300),
    ];
    const lines = formatExecutionPath(executionPathOf([...events, ...events])!);
    expect(lines).toContain('| tool.wait_agents | 2 | 300 | 100 | 200 | 1 |');
    expect(lines).toContain('| dispatch | 2 | 300 | 100 | 200 | 1 |');
  });

  it('keeps the worst status of a hop', () => {
    const events = [
      ...span({ runId: 'r1', stage: 'work', operation: 'acp_turn', startedAt: 0 }),
      ...span({ runId: 'r1', stage: 'work', operation: 'acp_turn', startedAt: 20, status: 'cancelled' }),
      ...span({ runId: 'r1', stage: 'work', operation: 'acp_turn', startedAt: 40, status: 'failed' }),
    ];
    expect(executionPathOf(events)!.latest.hops[0]).toMatchObject({ count: 3, status: 'failed' });
  });

  it('names who answered a run that needed no model, over the run\'s other executor', () => {
    const events = [
      ...span({ runId: 'r1', stage: 'surface', operation: 'host_policy_gates', startedAt: 0, executor: 'kernel' }),
      ...span({ runId: 'r1', stage: 'outcome', operation: 'answered_memory', startedAt: 10, executor: 'answered:memory' }),
    ];
    expect(executionPathOf(events)!.latest.executor).toBe('answered:memory');
  });

  it('lists a sub-agent under its parent run, and a local agent by its executor', () => {
    const events = [
      ...span({ runId: 'owner', stage: 'kernel', operation: 'model_request', startedAt: 0 }),
      ...span({ runId: 'child', parentRunId: 'owner', executor: 'local-agent:codex', stage: 'work', operation: 'acp_turn', startedAt: 5 }),
    ];
    const report = executionPathOf(events)!;
    expect(report.latest.runId).toBe('owner');
    expect(report.earlier).toEqual([]);
    expect(report.latest.children).toHaveLength(1);
    expect(report.latest.children[0]).toMatchObject({ runId: 'child', executor: 'local-agent:codex' });
  });

  it('reads a child run\'s owner and depth off its own spans', () => {
    const events = [
      ...span({ runId: 'owner', stage: 'kernel', operation: 'model_request', startedAt: 0 }),
      ...span({ runId: 'child', parentRunId: 'owner', owner: 'Ada', depth: 1, stage: 'route', startedAt: 5 }),
    ];
    expect(executionPathOf(events)!.latest.children[0]).toMatchObject({ runId: 'child', parentRunId: 'owner', owner: 'Ada', depth: 1 });
    const bare = executionPathOf(span({ runId: 'solo', stage: 'kernel', operation: 'model_request', startedAt: 0 }))!;
    expect(bare.latest).not.toHaveProperty('owner');
    expect(bare.latest).not.toHaveProperty('depth');
  });

  it('keeps the latest top-level run in full and counts the earlier ones past the limit', () => {
    const events = Array.from({ length: 13 }, (_, i) => span({ runId: `r${i}`, stage: 'kernel', operation: 'model_request', startedAt: i * 100 })).flat();
    const report = executionPathOf(events)!;
    expect(report.latest.runId).toBe('r12');
    expect(report.earlier).toHaveLength(10);
    expect(report.earlier[0]!.runId).toBe('r2');
    expect(report.omittedRuns).toBe(2);
  });
});

describe('formatting', () => {
  it('words hop and total times', () => {
    expect(formatHopMs(8210)).toBe('8,210ms');
    expect(formatHopMs(412_000)).toBe('412s');
    expect(formatHopMs(null)).toBe('?ms');
    expect(formatTotalMs(9100)).toBe('9.1s');
    expect(formatTotalMs(420)).toBe('420ms');
  });

  it('renders one line per run and the section with sub-agents indented under their parent', () => {
    const events = [
      ...span({ runId: 'r0', stage: 'kernel', operation: 'model_request', startedAt: 0 }, 50),
      ...span({ runId: 'r1', stage: 'surface', operation: 'host_tool_catalog', startedAt: 100 }, 20),
      ...span({ runId: 'r1', stage: 'kernel', operation: 'model_request', startedAt: 130 }, 1000),
      ...span({ runId: 'r1', stage: 'kernel', operation: 'model_request', startedAt: 1200 }, 1000),
      ...span({ runId: 'c1', parentRunId: 'r1', executor: 'local-agent:gemini', stage: 'work', operation: 'acp_turn', startedAt: 140 }, 30),
    ];
    const report = executionPathOf(events)!;
    expect(formatExecutionPathLine(report.latest)).toBe('kernel · surface.host_tool_catalog 20ms → kernel.model_request ×2 2,000ms · total 2.1s');
    const lines = formatExecutionPath(report);
    expect(lines).toContain('### Execution path');
    expect(lines).toContain('Latest run `r1` (entry `vscode`):');
    expect(lines).toContain('- sub-agent `c1` · local-agent:gemini · work.acp_turn 30ms · total 30ms');
    expect(lines).toContain('Earlier runs (1):');
    expect(lines).toContain('- `r0` · kernel · kernel.model_request 50ms · total 50ms');
  });
});
