/**
 * The API top-up product: the amount rule, the webhook-replay credit (once), the saved card, and the
 * refund clawback that can drive the wallet below zero and block paid usage.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../../test/fakeDb';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

const mocks = vi.hoisted(() => ({
  createOneTimeCheckoutSession: vi.fn(),
  retrieveCheckoutSession: vi.fn(),
  fetchSavedCard: vi.fn(),
  saveFundingCard: vi.fn(async () => undefined),
}));

vi.mock('../../../infrastructure/payment', () => ({
  buildPaymentProvider: () => ({
    createOneTimeCheckoutSession: mocks.createOneTimeCheckoutSession,
    retrieveCheckoutSession: mocks.retrieveCheckoutSession,
  }),
}));
vi.mock('../../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: vi.fn(async () => undefined),
}));
vi.mock('../../../infrastructure/payment/stripeOffSession', () => ({ fetchSavedCard: mocks.fetchSavedCard }));
vi.mock('./apiWalletFundingRepository', () => ({ saveFundingCard: mocks.saveFundingCard }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { apiTopUpPackId, apiTopUpProduct, resolveApiTopUpPack } from './apiTopUpProduct';
import { completePrepaidPack, prepaidPackSettler, startPrepaidPack } from '../prepaidPacks';
import { packReversalReference, prepaidPackReverser } from '../prepaidPackReversal';
import { apiUsdWallet } from '../../apiWallet/apiLedger';
import { API_MIN_TOP_UP_CENTS } from '../../pricing/apiPriceCard';
import { MAXIMUM_API_TOP_UP_CENTS } from './apiFunding';

const env = { STRIPE_SECRET_KEY: 'sk_test', APP_URL: 'https://app.example.com' } as unknown as Env;
const asDb = (db: ReturnType<typeof fakeDb>) => db as unknown as Db;
const aggregate = (total: string, holds = '0') => [{ total, expiring: '0', holds }];

const paid = (cents: number, metadataPack = apiTopUpPackId(cents)) => ({
  id: 'cs_1', paymentStatus: 'paid', amountTotalCents: cents, currency: 'usd', paymentIntentId: 'pi_1',
  subscriptionId: null, customerEmail: null,
  metadata: { purchaseKind: 'api_usd', tenantId: '7', packId: metadataPack, amountCents: String(cents) },
});

beforeEach(() => {
  mocks.createOneTimeCheckoutSession.mockReset();
  mocks.retrieveCheckoutSession.mockReset();
  mocks.fetchSavedCard.mockReset();
  mocks.saveFundingCard.mockClear();
});

describe('resolveApiTopUpPack', () => {
  it('accepts any whole-cent amount from the price-card minimum to the maximum, one cent buying one cent', () => {
    expect(resolveApiTopUpPack(apiTopUpPackId(API_MIN_TOP_UP_CENTS))).toEqual({
      id: `api-usd-${API_MIN_TOP_UP_CENTS}`, amountCents: API_MIN_TOP_UP_CENTS, units: API_MIN_TOP_UP_CENTS,
    });
    expect(resolveApiTopUpPack(apiTopUpPackId(MAXIMUM_API_TOP_UP_CENTS))?.units).toBe(MAXIMUM_API_TOP_UP_CENTS);
  });

  it('refuses under the minimum, over the maximum and anything that is not whole cents', () => {
    for (const id of [apiTopUpPackId(API_MIN_TOP_UP_CENTS - 1), apiTopUpPackId(MAXIMUM_API_TOP_UP_CENTS + 1), 'api-usd-12.5', 'api-usd-', 'credits-10', 'api-usd-1e5']) {
      expect(resolveApiTopUpPack(id), id).toBeNull();
    }
  });
});

describe('startPrepaidPack for an API top-up', () => {
  it('opens a one-off checkout for the OWNER-CHOSEN amount and asks the processor to keep the card', async () => {
    mocks.createOneTimeCheckoutSession.mockResolvedValue({ sessionId: 'cs_1', checkoutUrl: 'https://pay/cs_1' });
    const out = await startPrepaidPack(asDb(fakeDb()), env, apiTopUpProduct, {
      tenantId: 7, userId: 'u1', packId: apiTopUpPackId(2_345), appUrl: 'https://app.example.com',
    });
    expect(out).toEqual({ checkoutUrl: 'https://pay/cs_1', sessionId: 'cs_1' });
    expect(mocks.createOneTimeCheckoutSession).toHaveBeenCalledWith(expect.objectContaining({
      amountCents: 2_345, saveCardForOffSession: true,
      metadata: expect.objectContaining({ purchaseKind: 'api_usd', tenantId: '7', packId: 'api-usd-2345' }),
    }));
  });

  it('refuses an amount under the minimum before any checkout opens', async () => {
    await expect(startPrepaidPack(asDb(fakeDb()), env, apiTopUpProduct, {
      tenantId: 7, userId: 'u1', packId: apiTopUpPackId(500), appUrl: 'https://app.example.com',
    })).rejects.toMatchObject({ code: 'pack_not_found', status: 404 });
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
  });
});

describe('completing a top-up', () => {
  it('regression: a webhook replayed twice credits once, with a 12-month expiry, keyed on the payment', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(2_000));
    mocks.fetchSavedCard.mockResolvedValue({ customerId: 'cus_1', paymentMethodId: 'pm_1' });
    const db = fakeDb([[{ id: 1 }], aggregate('2000'), [], aggregate('2000')]);
    const settle = prepaidPackSettler(apiTopUpProduct);
    const settlement = { checkoutSessionId: 'cs_1', tenantId: 7, metadata: paid(2_000).metadata };

    expect(await settle(asDb(db), env, settlement)).toBe(true);
    expect(await settle(asDb(db), env, settlement)).toBe(false);

    const inserts = db.calls.filter((call) => call.kind === 'insert');
    expect(inserts).toHaveLength(2);
    expect(inserts[0]!.payload).toMatchObject({
      denomination: 'api_usd', amount: '2000', entryKind: 'grant', reference: 'api-usd:topup:pi_1',
      metadata: { kind: 'topup', packId: 'api-usd-2000', paymentRef: 'pi_1' },
    });
    const grant = inserts[0]!.payload as { expiresAt: Date };
    expect(grant.expiresAt.getUTCFullYear()).toBeGreaterThanOrEqual(new Date().getUTCFullYear() + 1);
    // The card is remembered once — on the credit that applied, never on the replay.
    expect(mocks.saveFundingCard).toHaveBeenCalledTimes(1);
    expect(mocks.saveFundingCard).toHaveBeenCalledWith(expect.anything(), 7, { customerId: 'cus_1', paymentMethodId: 'pm_1' });
  });

  it('refuses a capture that does not cover the chosen amount', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(1_500, apiTopUpPackId(2_000)));
    await expect(completePrepaidPack(asDb(fakeDb()), env, apiTopUpProduct, { tenantId: 7, checkoutSessionId: 'cs_1' }))
      .rejects.toMatchObject({ code: 'payment_short' });
  });
});

describe('refund / lost dispute of a top-up', () => {
  it('regression: writes ONE refund entry for the whole top-up, keyed on its payment, once', async () => {
    // nothing reversed yet, insert → applied; the replay finds the full (base-key) reversal and writes nothing.
    const db = fakeDb([[{ total: '0', full: '0' }], [{ id: 5 }], [{ total: '2000', full: '1' }]]);
    const reverse = prepaidPackReverser(apiTopUpProduct);
    const input = { metadata: paid(2_000).metadata, paymentRef: 'pi_1' };
    expect(await reverse(asDb(db), env, input)).toBe(true);
    expect(await reverse(asDb(db), env, input)).toBe(false);
    expect(db.calls[1]!.payload).toMatchObject({
      denomination: 'api_usd', amount: '-2000', entryKind: 'refund', reference: packReversalReference(apiTopUpProduct, 'pi_1'),
    });
    expect(packReversalReference(apiTopUpProduct, 'pi_1')).toBe('api-usd:topup:pi_1:reversal');
  });

  it('regression: a partial refund writes one entry per refund object, keyed on the refund id, with no running-total read', async () => {
    // no full reversal yet; both refund inserts apply.
    const db = fakeDb([[{ total: '0', full: '0' }], [{ id: 6 }], [{ id: 7 }]]);
    const refundProgress = { chargeCents: 2_000, refunds: [{ id: 're_a', cents: 500 }, { id: 're_b', cents: 300 }], full: false };
    expect(await prepaidPackReverser(apiTopUpProduct)(asDb(db), env, { metadata: paid(2_000).metadata, paymentRef: 'pi_1', refundProgress })).toBe(true);
    const inserts = db.calls.filter((call) => call.kind === 'insert').map((call) => call.payload);
    expect(inserts).toMatchObject([
      { amount: '-500', reference: 'api-usd:topup:pi_1:reversal:re_a' },
      { amount: '-300', reference: 'api-usd:topup:pi_1:reversal:re_b' },
    ]);
  });

  it('regression: a legacy full reversal (the :reversal key present) takes nothing more on a later refund event', async () => {
    const db = fakeDb([[{ total: '2000', full: '1' }]]);
    const refundProgress = { chargeCents: 2_000, refunds: [{ id: 're_a', cents: 2_000 }], full: true };
    expect(await prepaidPackReverser(apiTopUpProduct)(asDb(db), env, { metadata: paid(2_000).metadata, paymentRef: 'pi_1', refundProgress })).toBe(false);
    expect(db.calls.filter((call) => call.kind === 'insert')).toHaveLength(0);
  });

  it('acknowledges unreadable metadata without writing', async () => {
    const db = fakeDb();
    expect(await prepaidPackReverser(apiTopUpProduct)(asDb(db), env, { metadata: { tenantId: '7' }, paymentRef: 'pi_1' })).toBeNull();
    expect(await prepaidPackReverser(apiTopUpProduct)(asDb(db), env, { metadata: paid(2_000).metadata })).toBeNull();
    expect(db.calls).toHaveLength(0);
  });

  it('regression: a refund that drives the wallet below zero blocks paid usage (no hold, reads exhausted)', async () => {
    // $20 granted, $18 spent, $20 refunded: -$18 of balance.
    // Reads in order: the balance, `hold`'s lookup of an existing hold under the id (none), the balance again.
    const db = fakeDb([aggregate('-1800'), [], aggregate('-1800')]);
    expect(await apiUsdWallet.balance(asDb(db), env, 7)).toBe(-1800);
    const held = await apiUsdWallet.hold(asDb(db), env, 7, 5, 600);
    expect(held).toMatchObject({ ok: false, reason: 'insufficient_credit', balance: -1800 });
  });
});
