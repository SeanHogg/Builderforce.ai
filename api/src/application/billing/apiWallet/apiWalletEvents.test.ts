import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

const mocks = vi.hoisted(() => ({
  statement: vi.fn(async () => 'sent'),
  reload: vi.fn(async () => ({ status: 'skipped', reason: 'off' })),
  invalidate: vi.fn(async () => undefined),
  report: vi.fn(),
  seen: new Set<string>(),
}));

vi.mock('./apiStatementMailer', () => ({ sendStatementIfDue: mocks.statement }));
vi.mock('./autoReload', () => ({ maybeAutoReload: mocks.reload }));
vi.mock('./apiFunding', () => ({ invalidateApiBalanceView: mocks.invalidate }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
// A read-through cache that remembers: the loader runs only for a key not seen before.
vi.mock('../../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_e: unknown, key: string, load: () => Promise<unknown>) => {
    if (mocks.seen.has(key)) return undefined;
    mocks.seen.add(key);
    return load();
  },
}));

import { afterApiSettle } from './apiWalletEvents';

const env = {} as Env;
const db = {} as Db;

beforeEach(() => {
  Object.values(mocks).forEach((m) => { if (typeof m === 'function') m.mockClear(); });
  mocks.seen.clear();
});

describe('afterApiSettle', () => {
  it('regression: the first debit of a month triggers the statement once; later debits only check auto-reload', async () => {
    const now = new Date('2026-12-03T00:00:00Z');
    await afterApiSettle(env, 7, { db, now });
    await afterApiSettle(env, 7, { db, now });
    await afterApiSettle(env, 7, { db, now: new Date('2027-01-02T00:00:00Z') });
    expect(mocks.statement).toHaveBeenCalledTimes(2); // December, then January
    expect(mocks.reload).toHaveBeenCalledTimes(3);
    expect(mocks.invalidate).toHaveBeenCalledTimes(3);
  });

  it('never throws: a failing follow-up is reported', async () => {
    mocks.reload.mockRejectedValueOnce(new Error('boom'));
    await expect(afterApiSettle(env, 7, { db })).resolves.toBeUndefined();
    expect(mocks.report).toHaveBeenCalled();
  });
});
