import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({
  run: vi.fn(),
  kv: new Map<string, unknown>(),
}));

vi.mock('./prReconciliationService', () => ({
  PR_RECONCILIATION_POLICY_VERSION: 4,
  runPrTicketReconciliation: mocks.run,
}));
vi.mock('./githubCredentialCooldown', () => ({
  activeGithubCooldown: async () => null,
  githubCooldownFor: () => null,
  recordGithubCooldown: vi.fn(),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  peekCached: async (_env: unknown, key: string) => mocks.kv.get(key) ?? null,
  setCached: async (_env: unknown, key: string, value: unknown) => { mocks.kv.set(key, value); },
}));

const { runPrReconciliationSweep } = await import('./runPrReconciliationSweep');
const { BATCH_SIZES } = await import('../operations/batchSizes');

const ENV = {} as Env;
const repo = (id: string) => ({ id, tenantId: 1, credentialId: `cred-${id}`, lastRunAt: null });
const fakeDb = (rows: unknown[]) => ({
  select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => rows }) }) }),
}) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.kv.clear();
  mocks.run.mockResolvedValue({ runId: null, status: 'completed', summary: { total: 0 }, errors: 0 });
});

describe('scheduled PR reconciliation batching', () => {
  it('regression: the sweep stops at an explicit batchSize and reports the rest as pending', async () => {
    const r = await runPrReconciliationSweep(ENV, fakeDb([repo('a'), repo('b'), repo('c')]), { batchSize: 2 });
    expect(mocks.run).toHaveBeenCalledTimes(2);
    expect(r.completed).toBe(2);
    expect(r.pending).toBe(1);
  });

  it('regression: with no option the sweep defaults to the pr-ticket-reconciler entry of BATCH_SIZES', async () => {
    const rows = Array.from({ length: BATCH_SIZES['pr-ticket-reconciler'] + 3 }, (_, i) => repo(`r${i}`));
    const r = await runPrReconciliationSweep(ENV, fakeDb(rows));
    expect(mocks.run).toHaveBeenCalledTimes(BATCH_SIZES['pr-ticket-reconciler']);
    expect(r.pending).toBe(3);
  });

  it('reports nothing pending when every due repo fits the batch', async () => {
    const r = await runPrReconciliationSweep(ENV, fakeDb([repo('a')]), { batchSize: 5 });
    expect(r.pending).toBe(0);
  });
});
