import { describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({ loadLastRuns: vi.fn(), SUMMARY_MAX_LENGTH: 1_000 }));
vi.mock('./operationRunsRepository', () => repo);
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { LAST_RUNS_KV_KEY, readLastRunSummaries, recordLastRunSummary } from './lastRunSummaries';
import type { OperationLastRun } from '@builderforce/operations-contract';

function fakeKv(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    kv: {
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      put: vi.fn(async (k: string, v: string) => { store.set(k, v); }),
    } as unknown as KVNamespace,
  };
}

const run = (over: Partial<OperationLastRun> = {}): OperationLastRun => ({
  startedAt: '2026-12-07T10:00:00.000Z', finishedAt: '2026-12-07T10:00:01.000Z', ok: true,
  summary: 'swept=1', actorUserId: null, trigger: 'manual', durationMs: 1_000, ...over,
});

const DB = {} as never;

describe('lastRunSummaries', () => {
  it('reads the page column from KV alone and returns empty when the key is absent or KV is unbound', async () => {
    const { kv } = fakeKv({ [LAST_RUNS_KV_KEY]: JSON.stringify({ retention: run() }) });
    expect((await readLastRunSummaries({ AUTH_CACHE_KV: kv })).get('retention')).toEqual(run());
    expect((await readLastRunSummaries({ AUTH_CACHE_KV: fakeKv().kv })).size).toBe(0);
    expect((await readLastRunSummaries({ AUTH_CACHE_KV: undefined })).size).toBe(0);
    expect(repo.loadLastRuns).not.toHaveBeenCalled();
  });

  it('records a run over the existing map without touching operation_runs', async () => {
    const { kv, store } = fakeKv({ [LAST_RUNS_KV_KEY]: JSON.stringify({ retention: run() }) });
    await recordLastRunSummary({ AUTH_CACHE_KV: kv }, DB, 'db-vacuum', run({ ok: false, summary: 'x'.repeat(2_000) }));
    const saved = JSON.parse(store.get(LAST_RUNS_KV_KEY)!);
    expect(Object.keys(saved).sort()).toEqual(['db-vacuum', 'retention']);
    expect(saved['db-vacuum'].summary).toHaveLength(1_000);
    expect(repo.loadLastRuns).not.toHaveBeenCalled();
  });

  it('seeds an absent map from operation_runs at record time, while the database is awake', async () => {
    repo.loadLastRuns.mockResolvedValueOnce([['retention', run()]]);
    const { kv, store } = fakeKv();
    await recordLastRunSummary({ AUTH_CACHE_KV: kv }, DB, 'db-vacuum', run());
    expect(repo.loadLastRuns).toHaveBeenCalledWith(DB);
    expect(Object.keys(JSON.parse(store.get(LAST_RUNS_KV_KEY)!)).sort()).toEqual(['db-vacuum', 'retention']);
  });
});
