import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ facts: vi.fn(), post: vi.fn(), report: vi.fn() }));

vi.mock('./subscriptionFacts', () => ({ fetchSubscriptionFacts: mocks.facts }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../../../infrastructure/payment/stripeHttp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../infrastructure/payment/stripeHttp')>()),
  stripePost: mocks.post,
}));

import { priceMigrationKey, priceMigrationParams, runPlanPriceMigrate, targetPriceId } from './planPriceMigrate';

function fakeDb(rows: unknown[]) {
  const updates: Array<Record<string, unknown>> = [];
  const db = {
    select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => rows }) }) }) }),
    update: () => ({ set: (values: Record<string, unknown>) => { updates.push(values); return { where: async () => undefined }; } }),
  };
  return { db: db as never, updates };
}

const env = {
  STRIPE_SECRET_KEY: 'sk_test',
  STRIPE_PRICE_PRO_MONTHLY: 'price_pro_m_new',
  STRIPE_PRICE_PRO_YEARLY: 'price_pro_y_new',
  STRIPE_PRICE_TEAMS_MONTHLY: 'price_teams_m_new',
} as never;

const row = (id: number, extra: Record<string, unknown> = {}) => ({ id, plan: 'pro', billingCycle: 'monthly', subscriptionId: `sub_${id}`, ...extra });

beforeEach(() => {
  mocks.facts.mockReset();
  mocks.post.mockReset();
  mocks.report.mockReset();
  mocks.facts.mockResolvedValue({ periodEnd: '2027-01-10T00:00:00.000Z', itemId: 'si_1', priceId: 'price_old' });
  mocks.post.mockResolvedValue({});
});

describe('plan price migration helpers', () => {
  it('reads the target price id from the environment by plan and cycle, never inventing one', () => {
    expect(targetPriceId(env, 'pro', 'monthly')).toBe('price_pro_m_new');
    expect(targetPriceId(env, 'pro', 'yearly')).toBe('price_pro_y_new');
    expect(targetPriceId(env, 'teams', 'monthly')).toBe('price_teams_m_new');
    expect(targetPriceId(env, 'teams', 'yearly')).toBe('');
    expect(targetPriceId(env, 'free', 'monthly')).toBe('');
  });

  it('sends the new price with no proration', () => {
    expect(priceMigrationParams('price_x').toString()).toBe('price=price_x&proration_behavior=none');
  });

  it('the idempotency key is stable for the same move and differs by tenant or price', async () => {
    const a = await priceMigrationKey(1, 'sub_1', 'si_1', 'price_x');
    expect(await priceMigrationKey(1, 'sub_1', 'si_1', 'price_x')).toBe(a);
    expect(await priceMigrationKey(2, 'sub_1', 'si_1', 'price_x')).not.toBe(a);
    expect(await priceMigrationKey(1, 'sub_1', 'si_1', 'price_y')).not.toBe(a);
  });
});

describe('runPlanPriceMigrate', () => {
  it('regression: one subscription-item update per tenant, with a derived idempotency key and no proration', async () => {
    const { db, updates } = fakeDb([row(1)]);
    const now = new Date('2027-01-11T00:00:00.000Z');
    const result = await runPlanPriceMigrate(env, db, { now });

    expect(result).toMatchObject({ candidates: 1, migrated: 1, failed: 0 });
    expect(mocks.post).toHaveBeenCalledTimes(1);
    const [key, url, params, failure, idempotencyKey] = mocks.post.mock.calls[0]!;
    expect(key).toBe('sk_test');
    expect(url).toBe('https://api.stripe.com/v1/subscription_items/si_1');
    expect((params as URLSearchParams).get('proration_behavior')).toBe('none');
    expect((params as URLSearchParams).get('price')).toBe('price_pro_m_new');
    expect(failure).toEqual(expect.any(String));
    expect(idempotencyKey).toBe(await priceMigrationKey(1, 'sub_1', 'si_1', 'price_pro_m_new'));
    expect(updates).toEqual([{ planPriceMigratedAt: now }]);
  });

  it('a second run for the same move reuses the same idempotency key', async () => {
    const { db } = fakeDb([row(1)]);
    await runPlanPriceMigrate(env, db);
    await runPlanPriceMigrate(env, db);
    expect(mocks.post.mock.calls[0]![4]).toBe(mocks.post.mock.calls[1]![4]);
  });

  it('a tenant already on the target price is stamped migrated without a Stripe write', async () => {
    mocks.facts.mockResolvedValue({ periodEnd: '2027-01-10T00:00:00.000Z', itemId: 'si_1', priceId: 'price_pro_m_new' });
    const { db, updates } = fakeDb([row(1)]);
    expect(await runPlanPriceMigrate(env, db)).toMatchObject({ alreadyOnPrice: 1, migrated: 0 });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(updates).toHaveLength(1);
  });

  it('counts a plan and cycle with no configured price id and leaves the tenant for a later run', async () => {
    const { db, updates } = fakeDb([row(1, { plan: 'teams', billingCycle: 'yearly' })]);
    expect(await runPlanPriceMigrate(env, db)).toMatchObject({ missingPrice: 1, migrated: 0 });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('a Stripe failure is reported, the tenant is not stamped, and the run carries on', async () => {
    mocks.post.mockRejectedValueOnce(new Error('card_declined'));
    const { db, updates } = fakeDb([row(1), row(2)]);
    const result = await runPlanPriceMigrate(env, db);
    expect(result).toMatchObject({ failed: 1, migrated: 1 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(updates).toHaveLength(1);
  });
});
