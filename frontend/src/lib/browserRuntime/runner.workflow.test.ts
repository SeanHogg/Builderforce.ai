import { describe, expect, it, vi } from 'vitest';
import type { WorkflowMetric } from '@builderforce/agent-run';
import { runOnce, type BrowserRuntimeTransport } from './runner';

function transport(): BrowserRuntimeTransport & { report: ReturnType<typeof vi.fn> } {
  let claimed = false;
  return {
    claim: async () => (claimed ? null : ((claimed = true), { dispatchId: 'd1', model: 'm', role: 'dev', input: 'hi', taskId: null })),
    callModel: async () => 'prose answer',
    report: vi.fn(async () => undefined),
    openPullRequest: async () => null,
  };
}

describe('the browser worker runner measured (pipeline bench D1 baseline)', () => {
  it('regression: without a workflow sink the run and its report are unchanged', async () => {
    const t = transport();
    expect(await runOnce(t)).toBe('completed');
    expect(t.report).toHaveBeenCalledWith('d1', { status: 'completed', output: 'prose answer' });
  });

  it('regression: with a sink the claim, the prose turn and the report are closed spans, and the report is the same', async () => {
    const t = transport();
    const spans: WorkflowMetric[] = [];
    expect(await runOnce(t, { workflow: { workflow: (m) => { if (m.status !== 'running') spans.push(m); } } })).toBe('completed');
    expect(t.report).toHaveBeenCalledWith('d1', { status: 'completed', output: 'prose answer' });
    expect(spans.map((m) => [m.stage, m.operation, m.entryPoint])).toEqual([
      ['start', undefined, 'browser-worker'],
      ['kernel', 'model_request', 'browser-worker'],
      ['settle', 'host_settle', 'browser-worker'],
    ]);
    expect(spans.slice(1).every((m) => m.runId === 'd1')).toBe(true);
  });
});
