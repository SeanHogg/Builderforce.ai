import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ balance: vi.fn(), reported: [] as unknown[] }));
vi.mock('./creditLedger', () => ({ aiCreditsWallet: { balance: h.balance } }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (e: unknown) => { h.reported.push(e); } }));

import { loadCreditPolicy, tenantCreditPolicy } from './tenantCreditPolicy';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const db = {} as Db;
const env = {} as Env;
const access = (over: Partial<Parameters<typeof tenantCreditPolicy>[2]> = {}) => ({
  tenantId: 7, effectivePlan: 'pro' as const, limitsExempt: false, tenantUsageOverride: null, ...over,
});

beforeEach(() => { h.balance.mockReset(); h.reported.length = 0; });

describe('tenantCreditPolicy', () => {
  it('a paid plan with credits keeps paid models (and their fallback)', async () => {
    h.balance.mockResolvedValue(25);
    expect(await tenantCreditPolicy(db, env, access(), { routeOnly: true })).toMatchObject({
      paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false, balance: 25,
    });
    expect(h.balance).toHaveBeenCalledWith(db, env, 7);
  });

  it('regression: a route-only Free tenant is closed to paid models without opening a wallet handle', async () => {
    const handle = vi.fn(() => db);
    expect(await tenantCreditPolicy(handle, env, access({ effectivePlan: 'free' }), { routeOnly: true })).toMatchObject({
      paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true,
    });
    expect(handle).not.toHaveBeenCalled();
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('without routeOnly a Free tenant still reads its balance (the BYO fee gate needs it)', async () => {
    h.balance.mockResolvedValue(3);
    const policy = await tenantCreditPolicy(db, env, access({ effectivePlan: 'free' }));
    expect(policy).toMatchObject({ balance: 3, paidModelsAllowed: false });
  });

  it('a lazily built handle is opened only when the balance is needed', async () => {
    h.balance.mockResolvedValue(0);
    const handle = vi.fn(() => db);
    expect((await tenantCreditPolicy(handle, env, access(), { routeOnly: true })).paidModelsAllowed).toBe(false);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('regression: a handle that cannot be built is a failed read — reported, and the free tier', async () => {
    const outage = new Error('no database url');
    const policy = await tenantCreditPolicy(() => { throw outage; }, env, access(), { routeOnly: true });
    expect(policy.paidModelsAllowed).toBe(false);
    expect(h.reported).toEqual([outage]);
  });

  it('an unlimited-usage override is unmetered and never reads the wallet', async () => {
    expect((await tenantCreditPolicy(db, env, access({ effectivePlan: 'free', tenantUsageOverride: -1 }))).paidModelsAllowed).toBe(true);
    expect(h.balance).not.toHaveBeenCalled();
  });
});

describe('loadCreditPolicy', () => {
  it('regression: a failed balance read fails CLOSED by default', async () => {
    const outage = new Error('wallet down');
    const policy = await loadCreditPolicy(async () => { throw outage; }, access());
    expect(policy).toMatchObject({ balance: 0, paidModelsAllowed: false, disablePaidOverflow: true });
    expect(h.reported).toEqual([outage]);
  });

  it('regression: only a named failOpen decides a failed read as funded', async () => {
    const policy = await loadCreditPolicy(async () => { throw new Error('wallet down'); }, access(), { failOpen: { reason: 'test' } });
    expect(policy).toMatchObject({ paidModelsAllowed: true, autoOnly: false });
  });

  it('reads the balance through the injected reader', async () => {
    const read = vi.fn(async () => 12);
    expect((await loadCreditPolicy(read, access())).balance).toBe(12);
    expect(read).toHaveBeenCalledWith(7);
    expect(h.balance).not.toHaveBeenCalled();
  });
});
