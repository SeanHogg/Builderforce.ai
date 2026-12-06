/**
 * runAutonomousExecutionSweep: the candidate read takes its size from the operation's `batchSize`
 * (O8), and a throwing tenant / ticket is isolated through `eachRow` and reported (O3). The db is a
 * chain stub: only the two awaited statements (the idle probe, the candidate read) resolve.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const h = vi.hoisted(() => ({
  limits: [] as number[],
  results: [] as unknown[],
  reportCaughtError: vi.fn(),
  routeLaneEntry: vi.fn(async (..._a: unknown[]) => true),
  tenantMayRunAutonomously: vi.fn(async (..._a: unknown[]) => ({ allowed: true, availability: null })),
}));

vi.mock('../../infrastructure/database/connection', async (importOriginal) => {
  const chain = (): unknown => {
    const p: unknown = new Proxy(function () { /* callable */ }, {
      get: (_t, key) => {
        if (key === 'then') return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(h.results.shift()).then(res, rej);
        if (key === 'limit') return (n: number) => { h.limits.push(n); return p; };
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  return { ...(await importOriginal<object>()), buildDatabase: () => ({ select: chain }) };
});
vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: () => ({}) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: h.reportCaughtError }));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantMayRunAutonomously: h.tenantMayRunAutonomously }));
vi.mock('../swimlane/laneEntryTrigger', () => ({ routeLaneEntry: h.routeLaneEntry }));
vi.mock('./cloudRunLedger', () => ({ enforceCloudRunCap: vi.fn(async () => ({ allowed: true })) }));
vi.mock('./autoRunSkipLedger', () => ({ recordTenantAutoRunSkip: vi.fn(), clearTenantAutoRunSkip: vi.fn(async () => undefined) }));
vi.mock('./pendingAgentsUpgradeEmail', () => ({ sendPendingAgentsUpgradeEmail: vi.fn() }));
vi.mock('./autoExecBlockMemo', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadBlockMemo: async () => ({ isFresh: () => false, record: () => undefined, forget: () => undefined, save: async () => undefined }),
}));

import { MAX_CANDIDATES_PER_TICK, runAutonomousExecutionSweep } from './autonomousExecutionSweep';
import { createTickDispatchBudget } from './tickDispatchBudget';
import { BATCH_SIZES } from '../operations/batchSizes';

const ENV = {} as Env;
const cand = (taskId: number, tenantId: number) => ({ taskId, projectId: 1, tenantId, status: 'todo', updatedAt: new Date(0), assignedAgentRef: null, lastExecutionId: null });
const queue = (candidates: unknown[]) => { h.results.push([{ one: 1 }], candidates); };

beforeEach(() => {
  vi.clearAllMocks();
  h.limits.length = 0;
  h.results.length = 0;
});

describe('runAutonomousExecutionSweep batching and isolation', () => {
  it('regression: runAutonomousExecutionSweep reads an explicit batchSize of candidates', async () => {
    queue([]);
    await runAutonomousExecutionSweep(ENV, createTickDispatchBudget(), { batchSize: 3 });
    expect(h.limits.at(-1)).toBe(3);
  });

  it('regression: runAutonomousExecutionSweep defaults to the auto-exec entry of BATCH_SIZES', async () => {
    queue([]);
    await runAutonomousExecutionSweep(ENV, createTickDispatchBudget());
    expect(MAX_CANDIDATES_PER_TICK).toBe(BATCH_SIZES['auto-exec']);
    expect(h.limits.at(-1)).toBe(BATCH_SIZES['auto-exec']);
  });

  it('regression: runAutonomousExecutionSweep isolates a throwing ticket and reports it, the next ticket still dispatches', async () => {
    queue([cand(1, 10), cand(2, 10)]);
    h.routeLaneEntry.mockRejectedValueOnce(new Error('route failed')).mockResolvedValueOnce(true);
    const result = await runAutonomousExecutionSweep(ENV, createTickDispatchBudget());
    expect(result.dispatched).toBe(1);
    expect(h.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(h.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'runAutonomousExecutionSweep', context: { tenantId: 10, taskId: 1 } });
  });

  it('regression: runAutonomousExecutionSweep isolates a throwing tenant and reports it, the next tenant still dispatches', async () => {
    queue([cand(1, 10), cand(2, 20)]);
    h.tenantMayRunAutonomously.mockRejectedValueOnce(new Error('usage scan failed'));
    const result = await runAutonomousExecutionSweep(ENV, createTickDispatchBudget());
    expect(result.dispatched).toBe(1);
    expect(h.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(h.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'runAutonomousExecutionSweep', context: { tenantId: 10 } });
  });
});
