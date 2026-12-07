import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  facts: vi.fn(),
  recipients: vi.fn(),
  send: vi.fn(),
  sendTemplate: vi.fn(),
  invalidate: vi.fn(),
  report: vi.fn(),
  managedHost: vi.fn(),
}));

vi.mock('./subscriptionFacts', () => ({ fetchSubscriptionFacts: mocks.facts }));
vi.mock('../../tenant/tenantRecipients', () => ({ listTenantRecipients: mocks.recipients }));
vi.mock('../../email/sendEmail', () => ({ sendTransactionalEmail: mocks.send }));
vi.mock('../../../infrastructure/email/EmailService', () => ({ sendPlanChangeNoticeEmail: mocks.sendTemplate }));
vi.mock('../../tenant/tenantPlanCache', () => ({ invalidateTenantPlan: mocks.invalidate }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../../tenant/managedAgentHostSubscription', () => ({ getManagedAgentHostSubscription: mocks.managedHost }));

import { isNoticeDue, runPlanChangeNotice } from './planChangeNotice';

const PERIOD_END = '2027-01-10T00:00:00.000Z';

function fakeDb(rows: unknown[]) {
  const updates: Array<Record<string, unknown>> = [];
  const db = {
    select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => rows }) }) }) }),
    update: () => ({ set: (values: Record<string, unknown>) => { updates.push(values); return { where: async () => undefined }; } }),
  };
  return { db: db as never, updates };
}

const paid = (id: number, extra: Record<string, unknown> = {}) => ({
  id, plan: 'pro', billingStatus: 'active', externalSubscriptionId: `sub_${id}`, planChangeNotifiedAt: null, ...extra,
});

const env = { STRIPE_SECRET_KEY: 'sk_test' } as never;

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.facts.mockResolvedValue({ periodEnd: PERIOD_END, itemId: 'si_1', priceId: 'price_old' });
  mocks.recipients.mockResolvedValue([{ userId: 'u1', email: 'owner@example.com' }]);
  mocks.managedHost.mockResolvedValue(null);
  mocks.send.mockImplementation(async (_env, _db, _to, send: (ctx: { locale: string }) => Promise<void>) => { await send({ locale: 'en' }); return 'sent'; });
});

describe('isNoticeDue', () => {
  it('is due only for an active, subscribed, paid tenant that has not been noticed', () => {
    expect(isNoticeDue(paid(1))).toBe(true);
    expect(isNoticeDue(paid(1, { plan: 'free' }))).toBe(false);
    expect(isNoticeDue(paid(1, { billingStatus: 'trialing' }))).toBe(false);
    expect(isNoticeDue(paid(1, { externalSubscriptionId: null }))).toBe(false);
    expect(isNoticeDue(paid(1, { planChangeNotifiedAt: new Date() }))).toBe(false);
  });
});

describe('runPlanChangeNotice', () => {
  it('regression: mails owners of paid tenants only, once, through the transactional seam', async () => {
    const { db, updates } = fakeDb([paid(1), paid(2, { plan: 'free' }), paid(3, { planChangeNotifiedAt: new Date() })]);
    const result = await runPlanChangeNotice(env, db, { now: new Date('2026-12-10T00:00:00.000Z') });

    expect(result).toMatchObject({ candidates: 1, mailed: 1, stamped: 1, failed: 0 });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0]![2]).toBe('owner@example.com');
    expect(mocks.sendTemplate).toHaveBeenCalledWith(env, 'owner@example.com', { plan: 'pro', effectiveDate: PERIOD_END, appBaseUrl: expect.any(String), managedAgentHost: false }, 'en');
    // grandfathering stamp first, then the dedupe stamp
    expect(updates[0]).toMatchObject({ limitsEffectiveFrom: new Date(PERIOD_END) });
    expect(updates[1]).toMatchObject({ planChangeNotifiedAt: new Date('2026-12-10T00:00:00.000Z') });
    expect(mocks.invalidate).toHaveBeenCalledWith(env, 1);
  });

  it('a tenant with no reachable owner keeps its grandfathering stamp but is not marked noticed', async () => {
    mocks.recipients.mockResolvedValue([]);
    const { db, updates } = fakeDb([paid(1)]);
    const result = await runPlanChangeNotice(env, db);
    expect(result).toMatchObject({ mailed: 0, stamped: 1, skipped: 1 });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toHaveProperty('limitsEffectiveFrom');
  });

  it('skips a tenant whose subscription Stripe cannot return, touching nothing', async () => {
    mocks.facts.mockResolvedValue(null);
    const { db, updates } = fakeDb([paid(1)]);
    expect(await runPlanChangeNotice(env, db)).toMatchObject({ skipped: 1, stamped: 0, mailed: 0 });
    expect(updates).toHaveLength(0);
  });

  it('reports a failing tenant and carries on with the next', async () => {
    mocks.facts.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ periodEnd: PERIOD_END, itemId: 'si_2', priceId: null });
    const { db } = fakeDb([paid(1), paid(2)]);
    const result = await runPlanChangeNotice(env, db);
    expect(result).toMatchObject({ failed: 1, mailed: 1 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a Stripe key', async () => {
    const { db } = fakeDb([paid(1)]);
    expect(await runPlanChangeNotice({} as never, db)).toMatchObject({ candidates: 0 });
  });
});

describe('runPlanChangeNotice: the Managed AgentHost add-on', () => {
  it('tells a workspace with an active add-on that it moves to its new price, and no one else', async () => {
    mocks.managedHost.mockImplementation(async (_db, tenantId: number) => (tenantId === 1 ? { status: 'active' } : { status: 'cancelled' }));
    const { db } = fakeDb([paid(1), paid(2)]);
    await runPlanChangeNotice(env, db, { now: new Date('2026-12-10T00:00:00.000Z') });
    const inputs = mocks.sendTemplate.mock.calls.map((call) => call[2] as { managedAgentHost?: boolean });
    expect(inputs.map((input) => input.managedAgentHost)).toEqual([true, false]);
  });
});
