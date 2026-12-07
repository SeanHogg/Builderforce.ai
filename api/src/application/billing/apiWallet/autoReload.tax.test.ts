import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  reloaded: vi.fn(),
  balance: vi.fn(),
  credit: vi.fn(async () => true),
  charge: vi.fn(),
  calculate: vi.fn(),
  record: vi.fn(async () => undefined),
  report: vi.fn(),
  order: [] as string[],
}));

vi.mock('./apiWalletFundingRepository', () => ({
  loadFundingSettings: mocks.settings, autoReloadedSince: mocks.reloaded, disableAutoReload: vi.fn(),
}));
vi.mock('../../apiWallet/apiLedger', () => ({ apiUsdWallet: { balance: mocks.balance, credit: mocks.credit } }));
vi.mock('../../../infrastructure/payment/stripeOffSession', () => ({ chargeSavedCard: mocks.charge }));
vi.mock('../../../infrastructure/payment/stripeTax', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../infrastructure/payment/stripeTax')>()),
  calculateTax: mocks.calculate,
  recordTaxTransaction: mocks.record,
}));
vi.mock('../../tenant/tenantRecipients', () => ({ listTenantRecipients: vi.fn(async () => []) }));
vi.mock('../../email/sendEmail', () => ({ sendTransactionalEmail: vi.fn() }));
vi.mock('../../../infrastructure/email/EmailService', () => ({ sendApiAutoReloadDeclinedEmail: vi.fn() }));
vi.mock('../../../infrastructure/cache/readThroughCache', () => ({ invalidateCached: vi.fn(async () => undefined), getOrSetCached: async (_e: unknown, _k: string, l: () => Promise<unknown>) => l() }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));

import { maybeAutoReload } from './autoReload';

const taxOn = { STRIPE_SECRET_KEY: 'sk_test' } as unknown as Env;
const db = {} as Db;
const now = new Date('2026-12-10T00:00:00Z');
const enabled = {
  enabled: true, thresholdCents: 500, reloadCents: 2_000, monthlyCeilingCents: 4_000,
  hasSavedCard: true, stripeCustomerId: 'cus_1', stripePaymentMethodId: 'pm_1', disabledReason: null,
};

beforeEach(() => {
  Object.values(mocks).forEach((m) => { if (typeof m === 'function') m.mockReset(); });
  mocks.order.length = 0;
  mocks.settings.mockResolvedValue(enabled);
  mocks.reloaded.mockResolvedValue({ cents: 0, count: 0 });
  mocks.balance.mockResolvedValue(100);
  mocks.credit.mockImplementation(async () => { mocks.order.push('credit'); return true; });
  mocks.calculate.mockImplementation(async () => { mocks.order.push('calculate'); return { calculationId: 'taxcalc_1', amountTotalCents: 2_170, taxCents: 170 }; });
  mocks.charge.mockImplementation(async () => { mocks.order.push('charge'); return { status: 'succeeded', paymentIntentId: 'pi_9' }; });
  mocks.record.mockImplementation(async () => { mocks.order.push('record'); });
});

describe('maybeAutoReload with Stripe Tax', () => {
  it('tax on: calculates, charges the total, records the transaction, credits the PRE-TAX amount', async () => {
    expect(await maybeAutoReload(taxOn, 7, { db, now })).toEqual({ status: 'reloaded', amountCents: 2_000, credited: true });
    expect(mocks.order).toEqual(['calculate', 'charge', 'record', 'credit']);
    expect(mocks.calculate).toHaveBeenCalledWith('sk_test', expect.objectContaining({
      customerId: 'cus_1', amountCents: 2_000, idempotencyKey: 'api-reload:7:2026-12:1:tax',
    }));
    expect(mocks.charge).toHaveBeenCalledWith('sk_test', expect.objectContaining({
      amountCents: 2_170, idempotencyKey: 'api-reload:7:2026-12:1',
      metadata: expect.objectContaining({ tax_calculation: 'taxcalc_1', amountCents: '2000' }),
    }));
    expect(mocks.record).toHaveBeenCalledWith('sk_test', expect.objectContaining({ calculationId: 'taxcalc_1' }));
    expect(mocks.credit).toHaveBeenCalledWith(db, taxOn, expect.objectContaining({ tenantId: 7, amount: 2_000 }));
  });

  it('regression: auto-reload always charges tax-inclusive and credits pre-tax with no flag set', async () => {
    expect(await maybeAutoReload(taxOn, 7, { db, now })).toEqual({ status: 'reloaded', amountCents: 2_000, credited: true });
    expect(mocks.calculate).toHaveBeenCalledTimes(1);
    expect(mocks.record).toHaveBeenCalledTimes(1);
    const input = mocks.charge.mock.calls[0]?.[1] as { amountCents: number; metadata: Record<string, string> };
    expect(input.amountCents).toBe(2_170);
    expect(input.metadata.tax_calculation).toBe('taxcalc_1');
    expect(mocks.credit).toHaveBeenCalledWith(db, taxOn, expect.objectContaining({ amount: 2_000 }));
  });

  it('regression: a failed tax calculation charges nothing and is reported (retried on the next settle)', async () => {
    mocks.calculate.mockRejectedValue(new Error('customer_tax_location_invalid'));
    expect(await maybeAutoReload(taxOn, 7, { db, now })).toEqual({ status: 'failed' });
    expect(mocks.charge).not.toHaveBeenCalled();
    expect(mocks.credit).not.toHaveBeenCalled();
    expect(mocks.report).toHaveBeenCalled();
  });

  it('regression: a failed tax transaction commit is reported but the wallet is still credited', async () => {
    mocks.record.mockRejectedValue(new Error('stripe down'));
    expect(await maybeAutoReload(taxOn, 7, { db, now })).toEqual({ status: 'reloaded', amountCents: 2_000, credited: true });
    expect(mocks.report).toHaveBeenCalled();
    expect(mocks.credit).toHaveBeenCalledTimes(1);
  });
});
