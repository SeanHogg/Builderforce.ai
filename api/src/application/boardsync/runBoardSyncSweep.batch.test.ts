import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  limits: [] as number[],
}));

vi.mock('../integrations/integrationCredentialSecret', () => ({ integrationCredentialSecret: () => 'secret' }));
vi.mock('./SyncEngine', () => ({ SyncEngine: class {} }));
vi.mock('./drizzleStore', () => ({ createDrizzleStore: () => ({}) }));
vi.mock('./connectionCredentials', () => ({ loadConnectionCredentials: async () => null }));
vi.mock('./providers', () => ({ createBoardProvider: () => ({}), isPermanentBoardProviderError: () => false }));
vi.mock('./itsmIngest', () => ({ isItsmProvider: () => false, syncItsmConnection: async () => undefined }));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({ limit: async (n: number) => { mocks.limits.push(n); return mocks.rows.slice(0, n); } }),
        }),
      }),
    }),
  }),
}));

import { runBoardSyncSweep } from './runBoardSyncSweep';

const env = { NEON_DATABASE_URL: 'postgres://fake', JWT_SECRET: 'x' };
/** Polled just now with a long interval: read, but not due, so nothing is synced. */
const fresh = (id: number) => ({ id, tenantId: 1, provider: 'jira', lastPolledAt: new Date(), pollIntervalSec: 3600, status: 'active' });

beforeEach(() => {
  mocks.limits = [];
  mocks.rows = [];
});

describe('runBoardSyncSweep bound', () => {
  it('regression: runBoardSyncSweep reads a bounded, stalest-first page and reports notReached when more are active', async () => {
    mocks.rows = Array.from({ length: 501 }, (_, i) => fresh(i));

    const r = await runBoardSyncSweep(env);

    expect(mocks.limits).toEqual([501]);
    expect(r).toMatchObject({ due: 0, synced: 0, errors: 0, notReached: 1 });
  });

  it('regression: runBoardSyncSweep reports no notReached when every active connection fit in the page', async () => {
    mocks.rows = [fresh(1), fresh(2)];
    const r = await runBoardSyncSweep(env);
    expect(r).toEqual({ due: 0, synced: 0, drained: 0, errors: 0 });
  });

  it('"Sync now" scoped to a tenant treats every active connection as due, whatever its interval', async () => {
    mocks.rows = [fresh(1), fresh(2)];
    const r = await runBoardSyncSweep(env, { tenantId: 1 });
    // The fake credential loader returns nothing, so each due connection is counted as an error.
    expect(r).toMatchObject({ due: 2, errors: 2 });
  });
});
