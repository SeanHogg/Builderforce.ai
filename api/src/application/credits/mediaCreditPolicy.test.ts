import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ balance: vi.fn(), reported: [] as unknown[] }));
vi.mock('./creditLedger', () => ({ aiCreditsWallet: { balance: h.balance } }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (e: unknown) => { h.reported.push(e); } }));

import { mediaCreditPolicy } from './mediaCreditPolicy';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const db = {} as Db;
const env = {} as Env;
const access = (over: Partial<Parameters<typeof mediaCreditPolicy>[2]> = {}) => ({
  tenantId: 1, effectivePlan: 'pro' as const, limitsExempt: false, tenantUsageOverride: null, ...over,
});

beforeEach(() => { h.balance.mockReset(); h.reported.length = 0; });

describe('mediaCreditPolicy', () => {
  it('a paid plan with credits may use paid media models', async () => {
    h.balance.mockResolvedValue(40);
    expect(await mediaCreditPolicy(db, env, access())).toMatchObject({ paidModelsAllowed: true, autoOnly: false, balance: 40 });
  });

  it('regression: a paid plan at zero credits is served the free tier only', async () => {
    h.balance.mockResolvedValue(0);
    expect(await mediaCreditPolicy(db, env, access())).toMatchObject({ paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true });
  });

  it('Free is the free tier even with credits in the wallet', async () => {
    h.balance.mockResolvedValue(500);
    expect((await mediaCreditPolicy(db, env, access({ effectivePlan: 'free' }))).paidModelsAllowed).toBe(false);
  });

  it('a usage-limits-exempt caller or an unlimited-usage override is unmetered and never reads the wallet', async () => {
    expect((await mediaCreditPolicy(db, env, access({ limitsExempt: true, effectivePlan: 'free' }))).paidModelsAllowed).toBe(true);
    expect((await mediaCreditPolicy(db, env, access({ tenantUsageOverride: -1 }))).unmetered).toBe(true);
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('a failed balance read is reported and serves the free tier, never platform money on a guess', async () => {
    const outage = new Error('ledger down');
    h.balance.mockRejectedValue(outage);
    const policy = await mediaCreditPolicy(db, env, access());
    expect(policy.paidModelsAllowed).toBe(false);
    expect(h.reported).toEqual([outage]);
  });
});
