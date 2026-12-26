/** Who funds a call, as both completion routes carry it on after the gates. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const release = vi.hoisted(() => ({ credit: vi.fn(), api: vi.fn() }));
vi.mock('./creditGate', async (original) => ({ ...(await original<typeof import('./creditGate')>()), releaseHoldInBackground: release.credit }));
vi.mock('./apiWalletGate', async (original) => ({ ...(await original<typeof import('./apiWalletGate')>()), releaseApiHoldInBackground: release.api }));

import type { TenantAccess } from './access';
import { callFunding, type PreDispatchPassed } from './preDispatchGates';

const c = {} as Parameters<typeof callFunding>[0];
const access = { tenantId: 7, effectivePlan: 'free', premiumOverride: false } as unknown as TenantAccess;
const gates = (over: { autoOnly?: boolean; unmetered?: boolean; creditHoldId?: string | null; apiCall?: { holdId: string } | null } = {}) => ({
  creditPolicy: { autoOnly: over.autoOnly ?? false, unmetered: over.unmetered ?? false },
  creditHoldId: over.creditHoldId ?? null, apiCall: over.apiCall ?? null,
}) as unknown as PreDispatchPassed;

beforeEach(() => { release.credit.mockClear(); release.api.mockClear(); });

describe('callFunding', () => {
  it("leaves a metered caller on their own plan's pool", () => {
    const funding = callFunding(c, access, gates({ autoOnly: true }));
    expect(funding.poolAccess).toBe(access);
    expect(funding).toMatchObject({ isPro: false, creditRoute: { freeRoute: true, unmetered: false } });
  });

  it.each([['an unmetered caller', { unmetered: true }], ['an API-wallet call', { apiCall: { holdId: 'h' } }]])(
    'serves %s from the funded pool', (_name, over) => {
      const funding = callFunding(c, access, gates(over));
      expect(funding.poolAccess).toEqual({ ...access, premiumOverride: true });
      expect(funding.isPro).toBe(true);
    });

  it('gives back both holds only when asked', () => {
    const { releaseHold } = callFunding(c, access, gates({ creditHoldId: 'credit-1', apiCall: { holdId: 'api-1' } }));
    expect(release.credit).not.toHaveBeenCalled();
    releaseHold();
    expect(release.credit).toHaveBeenCalledWith(c, 7, 'credit-1');
    expect(release.api).toHaveBeenCalledWith(c, 7, 'api-1');
  });
});
