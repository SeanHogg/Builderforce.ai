import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { AI_CREDITS, API_USD } from '../kernel/denominations';
import { adminDirectoryPageFrom } from './adminDirectoryPage';
import { listAdminTenants } from './adminTenantDirectory';
import { listAdminUsers } from './adminUserDirectory';

const NOW = new Date('2026-12-07T12:00:00Z');

const tenantRow = (over: Record<string, unknown>) => ({
  id: 1, name: 'Acme', slug: 'acme', status: 'active', plan: 'free', billingStatus: 'none', billingCycle: null,
  billingEmail: null, billingUpdatedAt: null, externalCustomerId: null, externalSubscriptionId: null,
  tenantUsageOverride: null, premiumOverride: false, seatCount: null, trialEndsAt: null, isDemo: false,
  limitsEffectiveFrom: null, planChangeNotifiedAt: null, managedAgentHostStatus: null,
  discountCode: null, discountPercentOff: null, discountDurationYears: null, discountStatus: null, discountAppliedAt: null,
  createdAt: '2026-12-07T00:00:00.000Z', memberCount: 1, agentHostCount: 0, totalCount: 2,
  ...over,
});

describe('adminDirectoryPageFrom', () => {
  it('defaults to the historical 500-row page and clamps junk', () => {
    expect(adminDirectoryPageFrom({})).toEqual({ q: '', limit: 500, offset: 0 });
    expect(adminDirectoryPageFrom({ q: '  acme ', limit: '9999', offset: '-4' })).toEqual({ q: 'acme', limit: 500, offset: 0 });
    expect(adminDirectoryPageFrom({ limit: '25', offset: '50' })).toMatchObject({ limit: 25, offset: 50 });
  });
});

describe('listAdminTenants', () => {
  it('regression: a paying Teams workspace is paid, a trial is trialing, and wallets come from one batch', async () => {
    const db = fakeDb([
      { rows: [
        tenantRow({ id: 1, plan: 'teams', billingStatus: 'active', billingCycle: 'yearly', seatCount: 5, managedAgentHostStatus: 'active' }),
        tenantRow({ id: 2, plan: 'pro', billingStatus: 'trialing', trialEndsAt: '2026-12-20T00:00:00.000Z' }),
      ] } as never,
      [
        { tenantId: 1, denomination: API_USD, total: '1250', expiring: '0', holds: '0' },
        { tenantId: 1, denomination: AI_CREDITS, total: '300', expiring: '0', holds: '0' },
      ],
    ]);
    const { rows, total } = await listAdminTenants(db as never, adminDirectoryPageFrom({ q: 'acme' }), NOW);
    expect(total).toBe(2);
    expect(rows[0]).toMatchObject({
      id: 1, plan: 'teams', effectivePlan: 'teams', isPaid: true, isTrialing: false, billingCycle: 'yearly', seatCount: 5,
      managedAgentHost: 'active', apiWalletBalanceCents: 1250, aiCreditsBalance: 300,
    });
    expect(rows[1]).toMatchObject({
      id: 2, effectivePlan: 'pro', isPaid: false, isTrialing: true, trialEndsAt: '2026-12-20T00:00:00.000Z',
      managedAgentHost: 'none', apiWalletBalanceCents: 0, aiCreditsBalance: 0,
    });
    // Internal columns do not leak into the response.
    expect(rows[0]).not.toHaveProperty('isDemo');
    expect(rows[0]).not.toHaveProperty('totalCount');
    // One directory query + one grouped balance query: no per-row lookup.
    expect(db.calls.map((call) => call.kind)).toEqual(['execute', 'select']);
  });

  it('an empty page reads no balances', async () => {
    const db = fakeDb([{ rows: [] } as never]);
    expect(await listAdminTenants(db as never, adminDirectoryPageFrom({}), NOW)).toEqual({ rows: [], total: 0 });
    expect(db.calls).toHaveLength(1);
  });
});

describe('listAdminUsers', () => {
  it('adds the best workspace plan and whether any workspace is paid', async () => {
    const db = fakeDb([{ rows: [
      { id: 'u1', email: 'a@x.io', username: null, displayName: null, isSuperadmin: false, createdAt: '2026-01-01', accountType: 'standard', tenantCount: 2, totalCount: 1,
        workspaces: [{ plan: 'pro', billingStatus: 'trialing', trialEndsAt: '2026-12-20T00:00:00Z' }, { plan: 'teams', billingStatus: 'active' }] },
    ] } as never]);
    const { rows, total } = await listAdminUsers(db as never, adminDirectoryPageFrom({}), NOW);
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({ id: 'u1', tenantCount: 2, highestPlan: 'teams', hasPaidWorkspace: true });
    expect(rows[0]).not.toHaveProperty('workspaces');
  });
});
