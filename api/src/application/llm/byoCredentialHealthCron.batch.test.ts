import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const { reportCaughtError, probeProviders } = vi.hoisted(() => ({
  reportCaughtError: vi.fn(),
  probeProviders: vi.fn(async (_env: unknown, _tenantId: number): Promise<never[]> => []),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));
vi.mock('./byoCredentialAlerting', () => ({ notifyBrokenProviders: vi.fn(async () => []) }));
vi.mock('./byoCredentialHealth', () => ({
  probeTenantByoProviders: probeProviders,
  probeTenantOpenRouterConnections: vi.fn(async () => []),
}));

import { runByoCredentialHealthCron } from './byoCredentialHealthCron';
import { BATCH_SIZES } from '../operations/batchSizes';

const dbWithTenants = (ids: number[]) =>
  ({ execute: vi.fn(async () => ({ rows: ids.map((tenant_id) => ({ tenant_id })) })) }) as unknown as Db;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('runByoCredentialHealthCron batch size', () => {
  it('regression: runByoCredentialHealthCron probes only an explicit batchSize of tenants and flags the sweep truncated', async () => {
    const summary = await runByoCredentialHealthCron({} as Env, dbWithTenants([1, 2, 3]), { batchSize: 2 });
    expect(summary).toMatchObject({ tenantsProbed: 2, truncated: true });
    expect(probeProviders.mock.calls.map((c) => c[1])).toEqual([1, 2]);
  });

  it('regression: runByoCredentialHealthCron defaults to the byo-health entry of BATCH_SIZES', async () => {
    const summary = await runByoCredentialHealthCron({} as Env, dbWithTenants([1, 2, 3]));
    expect(BATCH_SIZES['byo-health']).toBeGreaterThanOrEqual(3);
    expect(summary).toMatchObject({ tenantsProbed: 3, truncated: false });
  });

  it('regression: runByoCredentialHealthCron reports a failing tenant and keeps probing the rest', async () => {
    probeProviders.mockRejectedValueOnce(new Error('probe down'));
    const summary = await runByoCredentialHealthCron({} as Env, dbWithTenants([1, 2]));
    expect(summary.tenantsProbed).toBe(2);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
  });
});
