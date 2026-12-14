/**
 * The cloud adapter's events / people / steering ports (PRD 35 WS3). Fakes only at the DB edge: the timeline writer, the
 * typed-claim ledger, the approval pause and the pending-steer reader.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  record: vi.fn(async (..._args: unknown[]) => undefined),
  claim: vi.fn(async (..._args: unknown[]) => ({ ok: true })),
  pause: vi.fn(async (..._args: unknown[]) => ({ approvalId: 'appr-3' })),
  steers: vi.fn(async (..._args: unknown[]) => [] as string[]),
}));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: h.record }));
vi.mock('../provenance/finishClaimService', () => ({ recordTypedExecutionClaim: h.claim }));
vi.mock('./executionPause', () => ({ pauseExecutionForQuestion: h.pause }));
vi.mock('./cloudLoopControl', () => ({ drainSteers: h.steers }));

import { durableHuman, pendingSteering, timelineSink } from './cloudAdapterPorts';

const run = { tenantId: 1, projectId: 2, taskId: 3, executionId: 4, cloudAgentRef: 'agent-x', agentLabel: 'Ada' };
const rowOf = (name: string) => h.record.mock.calls.map((c) => c[1] as Record<string, unknown>).find((r) => r.toolName === name);

beforeEach(() => vi.clearAllMocks());

describe('timelineSink', () => {
  it('records a dispatched call with its args, its capped result and its MEASURED duration', async () => {
    await timelineSink({} as never, run, () => null).emit({ kind: 'tool.dispatched', step: 1, tool: 'write_file', ok: true, callId: 'c1', args: { path: 'a.ts', summary: 's', content: 'x' }, result: { ok: true } }, { durationMs: 42 });
    expect(rowOf('write_file')).toMatchObject({ tenantId: 1, executionId: 4, category: 'tool', toolCallId: 'c1', detail: { path: 'a.ts', summary: 's' }, durationMs: 42 });
  });

  it('files a typed claim for a successful validation or review verdict — and only a successful one', async () => {
    const sink = timelineSink({} as never, run, () => null);
    await sink.emit({ kind: 'tool.dispatched', step: 1, tool: 'run_checks', ok: true, args: {}, result: {} });
    await sink.emit({ kind: 'tool.dispatched', step: 1, tool: 'builtin_reviews_record', ok: true, args: {}, result: {} });
    await sink.emit({ kind: 'tool.dispatched', step: 1, tool: 'run_command', ok: false, args: {}, result: {} });
    expect(h.claim.mock.calls.map((c) => (c[1] as { kind: string }).kind)).toEqual(['validation', 'review_verdict']);
  });

  it('restores the governance, finish, repetition and compaction rows in the shapes the UI reads', async () => {
    const sink = timelineSink({} as never, run, () => 'm-1');
    await sink.emit({ kind: 'policy.blocked', step: 1, tool: 'delete_file', gateId: 'g2', reason: 'no deletes' });
    await sink.emit({ kind: 'finish.blocked', step: 1, reason: 'review_verdict_missing', block: 'sign off first', detail: { roleKey: 'qa' } });
    await sink.emit({ kind: 'loop.repetition', step: 2, copies: 4, block: 'same words' });
    await sink.emit({ kind: 'context.compacted', step: 3, dropped: 6, beforeTokens: 90_000, afterTokens: 20_000, summarized: true });
    expect(rowOf('policy.blocked')).toMatchObject({ result: 'Blocked delete_file: no deletes' });
    expect(rowOf('finish.blocked')).toMatchObject({ detail: { reason: 'review_verdict_missing', roleKey: 'qa' } });
    expect(rowOf('llm.repetition_loop')).toMatchObject({ detail: { step: 2, model: 'm-1', copies: 4 } });
    expect(rowOf('context.compacted')?.result).toContain('builder-memory summary');
  });

  it('names a released model and why on the cascade row', async () => {
    await timelineSink({} as never, run, () => null).emit({ kind: 'model.cascade', step: 4, from: 'opus', status: 413, released: true });
    expect(rowOf('model.cascade')).toMatchObject({ detail: { step: 4, from: 'opus', reason: '413' } });
  });

  it('a sink that cannot write never fails the run', async () => {
    h.record.mockRejectedValueOnce(new Error('db down'));
    const sink = timelineSink({} as never, run, () => null);
    await expect(sink.emit({ kind: 'run.started', step: 0 })).resolves.toBeUndefined();
  });

  it("writes neither the outcome row nor the agent's run.finished: the ONE owner records both at the terminal transition", async () => {
    const sink = timelineSink({} as never, run, () => null);
    expect(sink.outcome).toBeUndefined();
    await sink.emit({ kind: 'run.finished', step: 3, outcome: 'finished' });
    expect(h.record).not.toHaveBeenCalled();
  });

  it('writes each CLOSED workflow span as one timeline row with its duration (an opening span writes nothing)', async () => {
    const sink = timelineSink({} as never, run, () => null);
    const opened = { schemaVersion: 1 as const, id: '1:1', stage: 'kernel' as const, runId: 'r-1', entryPoint: 'cloud', step: 2, operation: 'model_request' as const, status: 'running' as const, startedAt: 1 };
    await sink.workflow?.(opened);
    expect(h.record).not.toHaveBeenCalled();
    await sink.workflow?.({ ...opened, status: 'completed', endedAt: 41, durationMs: 40 });
    expect(rowOf('workflow.stage.1:1.completed')).toMatchObject({ tenantId: 1, executionId: 4, category: 'workflow', durationMs: 40, detail: { stage: 'kernel', operation: 'model_request', runId: 'r-1' } });
  });
});

describe('durableHuman', () => {
  it('reports a question as parked — the approval already exists, so it creates none', async () => {
    expect(await durableHuman({} as never, {} as never, run).ask('which db?')).toEqual({ kind: 'paused' });
    expect(h.pause).not.toHaveBeenCalled();
  });

  it('parks a governance gate on an approval and returns its id', async () => {
    const answer = await durableHuman({} as never, {} as never, run).approve!(
      { id: 'g1', effect: 'require-approval', reason: 'needs a person' },
      { tool: 'run_command', args: { command: 'ls' }, reason: 'needs a person' },
    );
    expect(answer).toEqual({ kind: 'paused', approvalId: 'appr-3' });
    expect(h.pause.mock.calls[0]?.[2]).toMatchObject({ executionId: 4, surface: 'durable', question: expect.stringContaining('run_command') });
  });
});

describe('pendingSteering', () => {
  it('drains the execution\'s steers at the current step, each exactly once (consumption is the dedupe), two identical ones included', async () => {
    h.steers.mockResolvedValueOnce(['go left', 'go left']);
    const drained = await pendingSteering({} as never, run, () => 7).drain();
    expect(drained).toEqual(['go left', 'go left']);
    expect(h.steers.mock.calls[0]?.[1]).toMatchObject({ executionId: 4, step: 7 });
  });

  it('regression: the drain carries no conversation array - drainSteers records and returns steers, the agent injects them', async () => {
    h.steers.mockResolvedValueOnce(['go right']);
    await pendingSteering({} as never, run, () => 1).drain();
    expect(h.steers.mock.calls.at(-1)?.[1]).not.toHaveProperty('messages');
  });
});
