import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: [] as Array<{ id: number; status: string; payload: string | null }>,
  enqueue: vi.fn(async (..._a: unknown[]) => undefined),
  post: vi.fn(async (..._a: unknown[]) => undefined as unknown),
  report: vi.fn(),
}));

vi.mock('./cloudChildRuns', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudChildRuns')>()),
  childRowsByHandle: async () => h.rows,
}));
vi.mock('./executionSteering', () => ({ enqueueExecutionMessage: h.enqueue, hasPendingPersonSteer: async () => false }));
vi.mock('../brain/BrainService', () => ({ BrainService: class { postExecutionUpdate = h.post; } }));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: h.report,
  reportedFallback: (fallback: unknown, details: Record<string, unknown>) => (error: unknown) => {
    h.report(error, { ...details, level: 'warning' });
    return fallback;
  },
}));

import { buildLiveOrchestration, type LiveParentRun } from './cloudLiveOrchestration';

const parent: LiveParentRun = {
  executionId: 10, tenantId: 1, projectId: 2, taskId: 3, taskTitle: 'T', taskDescription: null,
  cloudAgentRef: 'agent-1', agentLabel: 'Ada', payload: JSON.stringify({ chatId: 77 }),
};

function live() {
  const cap = buildLiveOrchestration({ env: {} as never, db: {} as never, runtime: {} as never, parent, heartbeat: async () => undefined });
  return cap.live!;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.rows = [{ id: 11, status: 'running', payload: null }];
});

describe('live.message', () => {
  it('queues the direction for the child and mirrors it into the originating chat', async () => {
    const res = await live().message('agent-11', 'use the v2 endpoint');
    expect(res).toEqual({ ok: true });
    expect(h.enqueue).toHaveBeenCalledTimes(1);
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(h.report).not.toHaveBeenCalled();
  });

  it('regression: a chat mirror that fails is REPORTED, and the direction still lands (never a silent catch)', async () => {
    const boom = new Error('chat store down');
    h.post.mockRejectedValueOnce(boom);
    const res = await live().message('agent-11', 'use the v2 endpoint');
    expect(res).toEqual({ ok: true });
    expect(h.enqueue).toHaveBeenCalledTimes(1);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report.mock.calls[0]?.[0]).toBe(boom);
    expect(h.report.mock.calls[0]?.[1]).toMatchObject({ operation: 'postDirectionToChat', level: 'warning' });
  });
});
