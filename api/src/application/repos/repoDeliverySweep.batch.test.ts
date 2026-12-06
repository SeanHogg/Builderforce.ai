import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({
  probe: vi.fn(),
  store: vi.fn(),
  report: vi.fn(),
  kv: new Map<string, unknown>(),
}));

vi.mock('../integrations/integrationCredentialSecret', () => ({ integrationCredentialSecret: () => 'secret' }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./repoDelivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./repoDelivery')>()),
  probeRepoDelivery: mocks.probe,
  storeRepoDelivery: mocks.store,
}));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  peekCached: async (_env: unknown, key: string) => mocks.kv.get(key) ?? null,
  setCached: async (_env: unknown, key: string, value: unknown) => { mocks.kv.set(key, value); },
}));

const { runRepoDeliverySweep, REPO_DELIVERY_PROBE_INTERVAL_MS } = await import('./repoDeliverySweep');
const { REPO_DELIVERY_STAMPS_KEY } = await import('./repoDelivery');

const ENV = {} as Env;
const verdict = {
  health: 'ok' as const, reason: null, openPullRequests: 3,
  buildStatus: 'success' as const, buildUrl: 'https://ci/1', buildBranch: 'main',
  buildAt: '2026-10-17T10:00:00.000Z',
};
const row = (id: string) => ({
  id, tenantId: 1, owner: 'acme', repo: id,
  ...verdict, buildAt: new Date(verdict.buildAt), probedAt: new Date(Date.now() - 2 * REPO_DELIVERY_PROBE_INTERVAL_MS),
});
const fakeDb = (rows: unknown[]) => ({
  select: () => ({ from: () => ({ leftJoin: () => ({ where: async () => rows }) }) }),
}) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.kv.clear();
  mocks.probe.mockResolvedValue(verdict);
});

describe('repo-delivery sweep batching', () => {
  it('regression: repo-delivery sweep stops at an explicit batchSize and leaves the rest due', async () => {
    const r = await runRepoDeliverySweep(ENV, fakeDb([row('a'), row('b'), row('c')]), { batchSize: 2 });
    expect(r.due).toBe(2);
    expect(mocks.probe).toHaveBeenCalledTimes(2);
    expect(Object.keys(mocks.kv.get(REPO_DELIVERY_STAMPS_KEY) as object)).toHaveLength(2);
  });

  it('regression: repo-delivery sweep isolates a throwing repo and reports it, the rest are probed', async () => {
    mocks.probe.mockImplementation(async (_e: unknown, _d: unknown, _s: unknown, _t: unknown, id: string) => {
      if (id === 'a') throw new Error('provider down');
      return verdict;
    });
    const r = await runRepoDeliverySweep(ENV, fakeDb([row('a'), row('b')]));
    expect(r.probed).toBe(1);
    expect(r.errors).toBe(1);
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/repos/repoDeliverySweep.ts',
      context: { repoId: 'a', repo: 'acme/a' },
    });
    // A failed probe is not stamped, so it is retried next tick.
    expect(Object.keys(mocks.kv.get(REPO_DELIVERY_STAMPS_KEY) as object)).toEqual(['b']);
  });
});
