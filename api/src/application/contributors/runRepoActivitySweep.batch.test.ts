import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({
  fetchSince: vi.fn(),
  ingest: vi.fn(),
  report: vi.fn(),
  kv: new Map<string, unknown>(),
}));

vi.mock('../integrations/integrationCredentialSecret', () => ({ integrationCredentialSecret: () => 'secret' }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../repos/resolveRepoCredential', () => ({
  resolveRepoCredential: async () => ({ token: 'tok' }),
  isResolveError: () => false,
}));
vi.mock('../repos/sources/RepoSource', () => ({ makeRepoFetch: () => fetch }));
vi.mock('./activitySourceFactory', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./activitySourceFactory')>()),
  createActivitySource: () => ({ fetchSince: mocks.fetchSince }),
}));
vi.mock('./activityIngest', () => ({ ingestActivityEvents: mocks.ingest }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  peekCached: async (_env: unknown, key: string) => mocks.kv.get(key) ?? null,
  setCached: async (_env: unknown, key: string, value: unknown) => { mocks.kv.set(key, value); },
}));

const { runRepoActivitySweep, REPO_ACTIVITY_STAMPS_KEY } = await import('./runRepoActivitySweep');

const ENV = {} as Env;
const repo = (id: string) => ({
  id, tenantId: 1, provider: 'github', owner: 'acme', repo: id, host: null,
  credentialId: 'cred-1', lastActivitySyncedAt: null,
});
const fakeDb = (rows: unknown[]) => ({
  select: () => ({ from: () => ({ where: async () => rows }) }),
  update: () => ({ set: () => ({ where: async () => undefined }) }),
}) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.kv.clear();
  mocks.fetchSince.mockResolvedValue([]);
  mocks.ingest.mockResolvedValue({ inserted: 0 });
});

describe('repo-activity sweep batching', () => {
  it('regression: repo-activity sweep stops at an explicit batchSize and leaves the rest due', async () => {
    const r = await runRepoActivitySweep(ENV, fakeDb([repo('a'), repo('b'), repo('c')]), { batchSize: 2 });
    expect(r.due).toBe(2);
    expect(r.synced).toBe(2);
    expect(Object.keys(mocks.kv.get(REPO_ACTIVITY_STAMPS_KEY) as object)).toHaveLength(2);
  });

  it('regression: repo-activity sweep isolates a throwing repo and reports it, the rest are synced', async () => {
    mocks.fetchSince.mockImplementation(async (_since: Date, _full: string, name: string) => {
      if (name === 'a') throw new Error('api down');
      return [];
    });
    const r = await runRepoActivitySweep(ENV, fakeDb([repo('a'), repo('b')]));
    expect(r.synced).toBe(1);
    expect(r.errors).toBe(1);
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/contributors/runRepoActivitySweep.ts',
      context: { repoId: 'a', repo: 'acme/a' },
    });
    // Stamped on attempt, success or failure: both repos retry on the interval, not every tick.
    expect(Object.keys(mocks.kv.get(REPO_ACTIVITY_STAMPS_KEY) as object).sort()).toEqual(['a', 'b']);
  });
});
