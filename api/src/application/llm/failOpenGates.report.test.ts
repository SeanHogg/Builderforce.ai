/**
 * A fail-open gate that swallows its error is a gate outage nobody can see. Each gate below
 * must keep failing OPEN (the request is still allowed) and must REPORT what went wrong.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: (...args: unknown[]) => reportCaughtError(...args),
  reportedFallback: <T>(fallback: T, details: Record<string, unknown>) => (error: unknown) => {
    reportCaughtError(error, { ...details, level: 'warning' });
    return fallback;
  },
}));

const getTenantUsageTotalsForEnv = vi.fn();
vi.mock('./tokenUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tokenUsage')>()),
  getTenantUsageTotalsForEnv: (...args: unknown[]) => getTenantUsageTotalsForEnv(...args),
}));

const getOrSetCached = vi.fn();
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: (...args: unknown[]) => getOrSetCached(...args),
}));

const loadCooledVendors = vi.fn();
vi.mock('../../infrastructure/auth/cooldownStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/auth/cooldownStore')>()),
  loadCooledVendors: (...args: unknown[]) => loadCooledVendors(...args),
}));

import { isPremiumCapExhausted } from './usageLedger';
import { isPaidOverflowExhausted } from './gatewayUsageLog';
import { tenantFundsOwnLlmRuns, tenantMayRunAutonomously } from './tenantTokenAvailability';
import { readCodingPoolHealth } from './poolHealth';

const env = {} as Env;
const boom = new Error('store down');

beforeEach(() => {
  reportCaughtError.mockReset();
  getTenantUsageTotalsForEnv.mockReset();
  getOrSetCached.mockReset();
  loadCooledVendors.mockReset();
});

describe('regression: fail-open gates report the error and still fail open', () => {
  it('isPremiumCapExhausted allows (false) and reports when the totals read throws', async () => {
    getTenantUsageTotalsForEnv.mockRejectedValue(boom);
    await expect(isPremiumCapExhausted(env, 7, 1_000)).resolves.toBe(false);
    expect(reportCaughtError).toHaveBeenCalledWith(boom, expect.objectContaining({ operation: 'isPremiumCapExhausted' }));
  });

  it('isPaidOverflowExhausted allows (false) and reports when the totals read throws', async () => {
    getTenantUsageTotalsForEnv.mockRejectedValue(boom);
    const access = { isSuperadmin: false, paidOverflowDailyCap: 1_000, effectivePlan: 'pro', tenantId: 7 } as never;
    await expect(isPaidOverflowExhausted(env, access)).resolves.toBe(false);
    expect(reportCaughtError).toHaveBeenCalledWith(boom, expect.objectContaining({ operation: 'isPaidOverflowExhausted' }));
  });

  it('tenantFundsOwnLlmRuns keeps the budget gate (false) and reports when the lookup throws', async () => {
    getOrSetCached.mockRejectedValue(boom);
    await expect(tenantFundsOwnLlmRuns(env, 7)).resolves.toBe(false);
    expect(reportCaughtError).toHaveBeenCalledWith(boom, expect.objectContaining({ operation: 'tenantFundsOwnLlmRuns' }));
  });

  it('tenantMayRunAutonomously allows the run and reports when the availability scan throws', async () => {
    const throwingDb = { select: () => { throw boom; } } as unknown as Db;
    const result = await tenantMayRunAutonomously(throwingDb, 7, env);
    expect(result.allowed).toBe(true);
    expect(reportCaughtError).toHaveBeenCalledWith(boom, expect.objectContaining({ operation: 'tenantMayRunAutonomously' }));
  });

  it('readCodingPoolHealth reports a healthy pool and reports when the cooldown store throws', async () => {
    loadCooledVendors.mockRejectedValue(boom);
    const health = await readCodingPoolHealth({} as never);
    expect(health.rateLimited).toBe(false);
    expect(reportCaughtError).toHaveBeenCalledWith(boom, expect.objectContaining({ operation: 'readCodingPoolHealth' }));
  });
});
