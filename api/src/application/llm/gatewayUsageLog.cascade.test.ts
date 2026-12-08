/**
 * `logCascadeFailovers` — the failover log and the provider auth alerts, written as one pair
 * for every completion surface.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ insertedRows: vi.fn(), raiseAlerts: vi.fn(async () => undefined) }));
vi.mock('./byoCredentialAlerting', () => ({ raiseProviderAuthAlertsFromFailovers: mocks.raiseAlerts }));
vi.mock('../../infrastructure/database/connection', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/database/connection')>()),
  buildTransactionalDatabase: () => ({
    insert: () => ({ values: (rows: unknown) => { mocks.insertedRows(rows); return Promise.resolve(); } }),
  }),
}));

import { logCascadeFailovers } from './gatewayUsageLog';

const env = {} as never;
const failovers = [{ model: 'm1', code: 401, kind: 'auth' }] as never;
const waitUntil = vi.fn();
const ctx = { waitUntil } as never;

beforeEach(() => {
  mocks.insertedRows.mockClear();
  mocks.raiseAlerts.mockClear();
  waitUntil.mockClear();
});

describe('logCascadeFailovers', () => {
  it('writes the failover rows attributed to the tenant and trace, then raises the auth alerts', () => {
    logCascadeFailovers(env, ctx, failovers, { tenantId: 3, requestId: 'trace-1' });
    expect(mocks.insertedRows).toHaveBeenCalledWith([
      expect.objectContaining({ model: 'm1', errorCode: 401, tenantId: 3, kind: 'auth', requestId: 'trace-1' }),
    ]);
    expect(mocks.raiseAlerts).toHaveBeenCalledWith(env, 3, failovers);
    expect(waitUntil).toHaveBeenCalledTimes(2);
  });

  it('a cascade with no failovers writes and alerts nothing', () => {
    logCascadeFailovers(env, ctx, [], { tenantId: 3, requestId: 'trace-1' });
    expect(mocks.insertedRows).not.toHaveBeenCalled();
    expect(mocks.raiseAlerts).not.toHaveBeenCalled();
    expect(waitUntil).not.toHaveBeenCalled();
  });
});
