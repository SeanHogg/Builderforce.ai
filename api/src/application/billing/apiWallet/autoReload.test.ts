import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  reloaded: vi.fn(),
  disable: vi.fn(async () => undefined),
  balance: vi.fn(),
  credit: vi.fn(async () => true),
  charge: vi.fn(),
  recipients: vi.fn(),
  declinedMail: vi.fn(async () => undefined),
  report: vi.fn(),
}));

vi.mock('./apiWalletFundingRepository', () => ({
  loadFundingSettings: mocks.settings, autoReloadedSince: mocks.reloaded, disableAutoReload: mocks.disable,
}));
vi.mock('../../apiWallet/apiLedger', () => ({ apiUsdWallet: { balance: mocks.balance, credit: mocks.credit } }));
vi.mock('../../../infrastructure/payment/stripeOffSession', () => ({ chargeSavedCard: mocks.charge }));
// Stripe Tax is priced and committed around the charge (autoReload.tax.test.ts covers it); here the
// jurisdiction owes no tax, so the charged total equals the reload amount.
vi.mock('../../../infrastructure/payment/stripeTax', () => ({
  calculateTax: async (_key: string, input: { amountCents: number }) => ({ calculationId: 'taxcalc_1', amountTotalCents: input.amountCents, taxCents: 0 }),
  recordTaxTransaction: async () => undefined,
}));
vi.mock('../../tenant/tenantRecipients', () => ({ listTenantRecipients: mocks.recipients }));
vi.mock('../../email/sendEmail', () => ({
  sendTransactionalEmail: async (_e: unknown, _d: unknown, _to: string, send: (c: { locale: string }) => Promise<void>) => send({ locale: 'en' }),
}));
vi.mock('../../../infrastructure/email/EmailService', () => ({ sendApiAutoReloadDeclinedEmail: mocks.declinedMail }));
vi.mock('../../../infrastructure/cache/readThroughCache', () => ({ invalidateCached: vi.fn(async () => undefined), getOrSetCached: async (_e: unknown, _k: string, l: () => Promise<unknown>) => l() }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));

import { maybeAutoReload } from './autoReload';

const env = { STRIPE_SECRET_KEY: 'sk_test' } as unknown as Env;
const db = {} as Db;
const now = new Date('2026-12-10T00:00:00Z');
const enabled = {
  enabled: true, thresholdCents: 500, reloadCents: 2_000, monthlyCeilingCents: 4_000,
  hasSavedCard: true, stripeCustomerId: 'cus_1', stripePaymentMethodId: 'pm_1', disabledReason: null,
};

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.settings.mockResolvedValue(enabled);
  mocks.reloaded.mockResolvedValue({ cents: 0, count: 0 });
  mocks.balance.mockResolvedValue(100);
  mocks.credit.mockResolvedValue(true);
  mocks.recipients.mockResolvedValue([{ userId: 'u1', email: 'owner@example.com' }]);
});

describe('maybeAutoReload', () => {
  it('charges the saved card off-session with a month+ordinal idempotency key and credits the wallet on the payment intent', async () => {
    mocks.charge.mockResolvedValue({ status: 'succeeded', paymentIntentId: 'pi_9' });
    expect(await maybeAutoReload(env, 7, { db, now })).toEqual({ status: 'reloaded', amountCents: 2_000, credited: true });
    expect(mocks.charge).toHaveBeenCalledWith('sk_test', expect.objectContaining({
      amountCents: 2_000, idempotencyKey: 'api-reload:7:2026-12:1',
      card: { customerId: 'cus_1', paymentMethodId: 'pm_1' },
    }));
    expect(mocks.credit).toHaveBeenCalledWith(db, env, expect.objectContaining({
      tenantId: 7, amount: 2_000, reference: 'api-usd:reload:pi_9',
    }));
  });

  it('regression: respects the monthly ceiling — no charge when another reload would cross it', async () => {
    mocks.reloaded.mockResolvedValue({ cents: 4_000, count: 2 });
    expect(await maybeAutoReload(env, 7, { db, now })).toEqual({ status: 'skipped', reason: 'ceiling' });
    expect(mocks.charge).not.toHaveBeenCalled();
  });

  it('regression: a declined card disables auto-reload and emails the owner; nothing is credited', async () => {
    mocks.charge.mockResolvedValue({ status: 'declined', reason: 'card_declined' });
    expect(await maybeAutoReload(env, 7, { db, now })).toEqual({ status: 'declined' });
    expect(mocks.disable).toHaveBeenCalledWith(db, 7, 'card_declined');
    expect(mocks.declinedMail).toHaveBeenCalledWith(env, 'owner@example.com', expect.objectContaining({ reloadCents: 2_000 }), 'en');
    expect(mocks.credit).not.toHaveBeenCalled();
  });

  it('costs one settings read for a tenant with no rule', async () => {
    mocks.settings.mockResolvedValue({ ...enabled, enabled: false });
    expect(await maybeAutoReload(env, 7, { db, now })).toEqual({ status: 'skipped', reason: 'off' });
    expect(mocks.balance).not.toHaveBeenCalled();
  });

  it('reports a transient processor failure and switches nothing off', async () => {
    mocks.charge.mockRejectedValue(new Error('Stripe is down'));
    expect(await maybeAutoReload(env, 7, { db, now })).toEqual({ status: 'failed' });
    expect(mocks.report).toHaveBeenCalled();
    expect(mocks.disable).not.toHaveBeenCalled();
  });
});
