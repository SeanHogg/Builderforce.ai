import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ facts: vi.fn(), post: vi.fn(), report: vi.fn(), pricing: vi.fn() }));

vi.mock('../../tenant/pricingConfiguration', () => ({ getPublishedPricing: mocks.pricing }));

vi.mock('./subscriptionFacts', () => ({ fetchSubscriptionFacts: mocks.facts }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../../../infrastructure/payment/stripeHttp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../infrastructure/payment/stripeHttp')>()),
  stripePost: mocks.post,
}));

import { isOnTarget, priceMigrationKey, priceMigrationParams, PRICE_MIGRATIONS, runPlanPriceMigrate, targetPriceId, targetToken } from './planPriceMigrate';
import { settings, tenants } from '../../../infrastructure/database/schema';

/**
 * A db whose N-th select returns the N-th entry of `perSelect` (one per product entry, in
 * `PRICE_MIGRATIONS` order: plans, then Managed AgentHost); further selects return nothing.
 * Each update records the table it wrote and the values.
 */
function fakeDb(...perSelect: unknown[][]) {
  const updates: Array<Record<string, unknown>> = [];
  const tables: unknown[] = [];
  let call = 0;
  const query = () => {
    const rows = perSelect[call++] ?? [];
    const chain = { where: () => ({ orderBy: () => ({ limit: async () => rows }) }) };
    return { ...chain, innerJoin: () => chain };
  };
  const db = {
    select: () => ({ from: query }),
    update: (table: unknown) => ({ set: (values: Record<string, unknown>) => { tables.push(table); updates.push(values); return { where: async () => undefined }; } }),
  };
  return { db: db as never, updates, tables };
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
  mocks.pricing.mockReset();
  mocks.pricing.mockResolvedValue({ currency: 'USD', pricing: { managedAgentHost: { perAgentHostMonthly: 39 } } });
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
    expect(priceMigrationParams({ kind: 'price', priceId: 'price_x' })!.toString()).toBe('price=price_x&proration_behavior=none');
  });

  it('an inline amount keeps the item product and sends no proration', () => {
    const params = priceMigrationParams({ kind: 'amount', unitAmountCents: 3900, currency: 'USD', interval: 'month' }, { productId: 'prod_host' })!;
    expect(Object.fromEntries(params)).toEqual({
      'price_data[currency]': 'usd',
      'price_data[product]': 'prod_host',
      'price_data[unit_amount]': '3900',
      'price_data[recurring][interval]': 'month',
      proration_behavior: 'none',
    });
    expect(priceMigrationParams({ kind: 'amount', unitAmountCents: 3900, currency: 'usd', interval: 'month' }, {})).toBeNull();
  });

  it('an item is on an inline target only when amount, currency and interval all match', () => {
    const target = { kind: 'amount', unitAmountCents: 3900, currency: 'usd', interval: 'month' } as const;
    const facts = { periodEnd: '', itemId: 'si', priceId: 'price_inline', currency: 'usd', interval: 'month' };
    expect(isOnTarget(target, { ...facts, unitAmountCents: 3900 })).toBe(true);
    expect(isOnTarget(target, { ...facts, unitAmountCents: 4900 })).toBe(false);
    expect(isOnTarget(target, { ...facts, unitAmountCents: 3900, currency: 'eur' })).toBe(false);
    expect(targetToken(target)).toBe('amount:usd:3900:month');
  });

  it('every product entry is data: plans first, then Managed AgentHost', () => {
    expect(PRICE_MIGRATIONS.map((m) => m.product)).toEqual(['plan', 'managed_agent_host']);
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
    const { db } = fakeDb([row(1)], [], [row(1)], []);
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

  it('regression: moves a $49 Managed AgentHost subscription to the published $39 amount, no proration, stamped once', async () => {
    mocks.facts.mockResolvedValue({
      periodEnd: '2027-01-10T00:00:00.000Z', itemId: 'si_host', priceId: 'price_inline_49',
      unitAmountCents: 4900, currency: 'usd', interval: 'month', productId: 'prod_host',
    });
    const { db, updates, tables } = fakeDb([], [{ tenantId: 7, subscriptionId: 'sub_host' }]);
    const now = new Date('2027-01-11T00:00:00.000Z');
    const result = await runPlanPriceMigrate(env, db, { now });

    expect(result).toMatchObject({ candidates: 1, migrated: 1, failed: 0 });
    expect(mocks.post).toHaveBeenCalledTimes(1);
    const [, url, params, , idempotencyKey] = mocks.post.mock.calls[0]!;
    expect(url).toBe('https://api.stripe.com/v1/subscription_items/si_host');
    expect((params as URLSearchParams).get('price_data[unit_amount]')).toBe('3900');
    expect((params as URLSearchParams).get('price_data[product]')).toBe('prod_host');
    expect((params as URLSearchParams).get('proration_behavior')).toBe('none');
    expect(idempotencyKey).toBe(await priceMigrationKey(7, 'sub_host', 'si_host', 'amount:usd:3900:month'));
    expect(tables).toEqual([settings]);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toHaveProperty('value');
  });

  it('a Managed AgentHost already on the published amount is stamped without a Stripe write', async () => {
    mocks.facts.mockResolvedValue({ periodEnd: '', itemId: 'si_host', priceId: 'p', unitAmountCents: 3900, currency: 'usd', interval: 'month', productId: 'prod_host' });
    const { db, tables } = fakeDb([], [{ tenantId: 7, subscriptionId: 'sub_host' }]);
    expect(await runPlanPriceMigrate(env, db)).toMatchObject({ alreadyOnPrice: 1, migrated: 0 });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(tables).toEqual([settings]);
  });

  it('counts a Managed AgentHost as missing a price when nothing is published, and does not stamp it', async () => {
    mocks.pricing.mockResolvedValue({ currency: 'USD', pricing: { managedAgentHost: { perAgentHostMonthly: 0 } } });
    const { db, updates } = fakeDb([], [{ tenantId: 7, subscriptionId: 'sub_host' }]);
    expect(await runPlanPriceMigrate(env, db)).toMatchObject({ missingPrice: 1 });
    expect(mocks.facts).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('plans and Managed AgentHost subscriptions migrate in the same run', async () => {
    mocks.facts
      .mockResolvedValueOnce({ periodEnd: '', itemId: 'si_1', priceId: 'price_old' })
      .mockResolvedValueOnce({ periodEnd: '', itemId: 'si_host', priceId: 'p', unitAmountCents: 4900, currency: 'usd', interval: 'month', productId: 'prod_host' });
    const { db, tables } = fakeDb([row(1)], [{ tenantId: 1, subscriptionId: 'sub_host' }]);
    expect(await runPlanPriceMigrate(env, db)).toMatchObject({ candidates: 2, migrated: 2 });
    expect(tables).toEqual([tenants, settings]);
  });
});
