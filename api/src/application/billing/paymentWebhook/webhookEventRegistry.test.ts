import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  markCardValidatedByCustomer: vi.fn(),
  markCardValidationFailedByCustomer: vi.fn(async () => true),
  setSubscriptionState: vi.fn(async () => 1),
  oneOffSettler: vi.fn(async () => true),
  oneOffSettlerFor: vi.fn(),
  purchaseReverser: vi.fn(async () => true),
  purchaseReverserFor: vi.fn(),
  addonRecorder: vi.fn(async () => true),
  addonRecorderFor: vi.fn(),
  markDiscountRedeemed: vi.fn(async () => undefined),
  recordReferralConversion: vi.fn(async () => undefined),
  reportCaughtError: vi.fn(),
  detachCards: vi.fn(async () => 1),
  handleWebhookEvent: vi.fn(async () => undefined),
}));

vi.mock('../../tenant/cardValidationService', () => ({
  markCardValidatedByCustomer: mocks.markCardValidatedByCustomer,
  markCardValidationFailedByCustomer: mocks.markCardValidationFailedByCustomer,
}));
vi.mock('../../developer/extensionBilling', () => ({ setSubscriptionState: mocks.setSubscriptionState }));
vi.mock('../purchaseRegistry', () => ({
  oneOffSettlerFor: mocks.oneOffSettlerFor,
  purchaseReverserFor: mocks.purchaseReverserFor,
  addonRecorderFor: mocks.addonRecorderFor,
}));
vi.mock('../../tenant/discountCodeService', () => ({ markDiscountRedeemed: mocks.markDiscountRedeemed }));
vi.mock('../../sales/recordReferralConversion', () => ({ recordReferralConversion: mocks.recordReferralConversion }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.reportCaughtError }));
vi.mock('../../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../infrastructure/database/connection')>()),
  buildDatabase: vi.fn(() => ({ built: true })),
}));

import { dispatchWebhookEvent } from './dispatchWebhookEvent';
import { PAYMENT_WEBHOOK_HANDLERS } from './webhookEventRegistry';
import type { WebhookHandler, WebhookHandlerContext } from './types';

const DB = { requestDb: true };

function ctx(event: Record<string, unknown>): WebhookHandlerContext {
  return {
    event: { externalCustomerId: 'cus_1', externalSubscriptionId: 'sub_1', raw: {}, ...event } as never,
    env: {} as never,
    db: () => DB as never,
    paymentProvider: { parseWebhook: vi.fn(), detachCards: mocks.detachCards } as never,
    tenantService: { handleWebhookEvent: mocks.handleWebhookEvent },
  };
}

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockClear();
  mocks.markCardValidationFailedByCustomer.mockResolvedValue(true);
  mocks.oneOffSettlerFor.mockReturnValue(mocks.oneOffSettler);
  mocks.purchaseReverserFor.mockReturnValue(mocks.purchaseReverser);
  mocks.addonRecorderFor.mockReturnValue(mocks.addonRecorder);
});

describe('registry shape', () => {
  it('has a non-empty handler list for every event type', () => {
    for (const [type, handlers] of Object.entries(PAYMENT_WEBHOOK_HANDLERS)) {
      expect(handlers.length, type).toBeGreaterThan(0);
    }
  });
});

describe('dispatch per event type', () => {
  it.each(['subscription.activated', 'subscription.renewed', 'subscription.cancelled', 'payment.succeeded', 'payment.failed'])(
    '%s moves the plan, records the referral and acknowledges processed',
    async (type) => {
      const out = await dispatchWebhookEvent(ctx({ type }));
      expect(mocks.handleWebhookEvent).toHaveBeenCalledTimes(1);
      expect(mocks.recordReferralConversion).toHaveBeenCalledWith(DB, {}, expect.objectContaining({ type }));
      expect(mocks.markDiscountRedeemed).not.toHaveBeenCalled();
      expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
    },
  );

  it('subscription.activated with a discount redemption redeems it for the signed tenant', async () => {
    await dispatchWebhookEvent(ctx({ type: 'subscription.activated', tenantId: 7, discountRedemptionId: 'r1' }));
    expect(mocks.markDiscountRedeemed).toHaveBeenCalledWith(DB, 7, 'r1');
  });

  it('subscription.activated with a discount but no tenant fails so the processor retries', async () => {
    const out = await dispatchWebhookEvent(ctx({ type: 'subscription.activated', discountRedemptionId: 'r1' }));
    expect(out).toMatchObject({ kind: 'failure', operation: 'handleWebhookEvent' });
  });

  it('subscription.past_due invalidates the card FIRST, then still runs the plan transition', async () => {
    const out = await dispatchWebhookEvent(ctx({ type: 'subscription.past_due', tenantId: 3 }));
    expect(mocks.markCardValidationFailedByCustomer).toHaveBeenCalledWith({}, 'cus_1', 3);
    expect(mocks.handleWebhookEvent).toHaveBeenCalledTimes(1);
    expect(mocks.markCardValidationFailedByCustomer.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.handleWebhookEvent.mock.invocationCallOrder[0]!);
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
  });

  it('regression: a failing past-due card clear is reported and does not fail the webhook', async () => {
    mocks.markCardValidationFailedByCustomer.mockRejectedValueOnce(new Error('db'));
    const out = await dispatchWebhookEvent(ctx({ type: 'subscription.past_due' }));
    expect(mocks.reportCaughtError).toHaveBeenCalled();
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
  });

  it.each(['addon.activated', 'addon.past_due', 'addon.cancelled'])(
    '%s with a purchaseKind goes to the add-on recorder and never the plan handler',
    async (type) => {
      const event = { type, purchaseKind: 'business_phone' };
      const out = await dispatchWebhookEvent(ctx(event));
      expect(mocks.addonRecorderFor).toHaveBeenCalledWith('business_phone');
      expect(mocks.addonRecorder).toHaveBeenCalledWith(DB, {}, expect.objectContaining(event));
      expect(mocks.handleWebhookEvent).not.toHaveBeenCalled();
      expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
    },
  );

  it('an add-on kind with no recorder is acknowledged as unprocessed', async () => {
    mocks.addonRecorderFor.mockReturnValue(null);
    const out = await dispatchWebhookEvent(ctx({ type: 'addon.activated', purchaseKind: 'unknown_kind' }));
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: false } });
  });

  it('card.validated stamps the card and detaches the displaced one', async () => {
    mocks.markCardValidatedByCustomer.mockResolvedValue({ known: true, replacedPaymentMethodId: 'pm_old' });
    const out = await dispatchWebhookEvent(ctx({ type: 'card.validated', paymentBrand: 'visa', paymentLast4: '4242', paymentMethodId: 'pm_new', tenantId: 2, billingEmail: 'a@b.c' }));
    expect(mocks.markCardValidatedByCustomer).toHaveBeenCalledWith({}, 'cus_1',
      { brand: 'visa', last4: '4242', paymentMethodId: 'pm_new' },
      { tenantId: 2, billingEmail: 'a@b.c' });
    expect(mocks.detachCards).toHaveBeenCalledWith({ paymentMethodId: 'pm_old' });
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
  });

  it('card.validated for an unknown customer is acknowledged as unprocessed', async () => {
    mocks.markCardValidatedByCustomer.mockResolvedValue({ known: false });
    const out = await dispatchWebhookEvent(ctx({ type: 'card.validated' }));
    expect(mocks.detachCards).not.toHaveBeenCalled();
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: false } });
  });

  it('card.validation_failed marks the validation failed', async () => {
    const out = await dispatchWebhookEvent(ctx({ type: 'card.validation_failed', tenantId: 4 }));
    expect(mocks.markCardValidationFailedByCustomer).toHaveBeenCalledWith({}, 'cus_1', 4);
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
  });

  it('a card handler throw answers a failure (500, processor retries)', async () => {
    mocks.markCardValidationFailedByCustomer.mockRejectedValueOnce(new Error('db'));
    const out = await dispatchWebhookEvent(ctx({ type: 'card.validation_failed' }));
    expect(out).toMatchObject({ kind: 'failure', operation: 'cardValidation', message: 'Processing failed' });
  });

  it.each([
    ['extension.subscription.activated', 'active'],
    ['extension.subscription.past_due', 'past_due'],
    ['extension.subscription.cancelled', 'cancelled'],
  ])('%s sets the install subscription state to %s', async (type, state) => {
    mocks.setSubscriptionState.mockResolvedValueOnce(2);
    const out = await dispatchWebhookEvent(ctx({ type }));
    expect(mocks.setSubscriptionState).toHaveBeenCalledWith(DB, {}, { subscriptionRef: 'sub_1', state });
    expect(out).toEqual({ kind: 'json', body: { received: true, matched: 2 } });
  });

  it('regression: an extension subscription failure is acknowledged with matched 0, never 500', async () => {
    mocks.setSubscriptionState.mockRejectedValueOnce(new Error('db'));
    const out = await dispatchWebhookEvent(ctx({ type: 'extension.subscription.cancelled' }));
    expect(out).toEqual({ kind: 'json', body: { received: true, matched: 0 } });
    expect(mocks.reportCaughtError).toHaveBeenCalled();
  });

  it.each(['checkout.completed', 'invoice.paid'])('%s settles through the purchase registry', async (type) => {
    const out = await dispatchWebhookEvent(ctx({ type, purchaseKind: 'credit_pack', checkoutSessionId: 'cs_1', tenantId: 9, metadata: { a: 'b' } }));
    expect(mocks.oneOffSettlerFor).toHaveBeenCalledWith('credit_pack');
    expect(mocks.oneOffSettler).toHaveBeenCalledWith({ built: true }, {}, { checkoutSessionId: 'cs_1', tenantId: 9, metadata: { a: 'b' } });
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
  });

  it('a one-off with no settler or no session id is acknowledged as unprocessed', async () => {
    mocks.oneOffSettlerFor.mockReturnValue(null);
    expect(await dispatchWebhookEvent(ctx({ type: 'checkout.completed', purchaseKind: 'x', checkoutSessionId: 'cs' })))
      .toEqual({ kind: 'json', body: { received: true, processed: false } });
    mocks.oneOffSettlerFor.mockReturnValue(mocks.oneOffSettler);
    expect(await dispatchWebhookEvent(ctx({ type: 'invoice.paid', purchaseKind: 'x' })))
      .toEqual({ kind: 'json', body: { received: true, processed: false } });
  });

  it('regression: a throwing settlement is acknowledged (received, processed false), never 500', async () => {
    mocks.oneOffSettler.mockRejectedValueOnce(new Error('already recorded'));
    const out = await dispatchWebhookEvent(ctx({ type: 'checkout.completed', purchaseKind: 'k', checkoutSessionId: 'cs' }));
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: false } });
    expect(mocks.reportCaughtError).toHaveBeenCalled();
  });

  it('purchase.reversed hands the metadata to the kind reverser', async () => {
    const out = await dispatchWebhookEvent(ctx({ type: 'purchase.reversed', purchaseKind: 'credit_pack', metadata: { m: '1' } }));
    expect(mocks.purchaseReverser).toHaveBeenCalledWith({ built: true }, {}, { metadata: { m: '1' } });
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: true } });
  });

  it('purchase.reversed with no reverser is acknowledged as unprocessed; a throw is a failure', async () => {
    mocks.purchaseReverserFor.mockReturnValueOnce(null);
    expect(await dispatchWebhookEvent(ctx({ type: 'purchase.reversed', purchaseKind: 'x' })))
      .toEqual({ kind: 'json', body: { received: true, processed: false } });
    mocks.purchaseReverser.mockRejectedValueOnce(new Error('boom'));
    expect(await dispatchWebhookEvent(ctx({ type: 'purchase.reversed', purchaseKind: 'credit_pack' })))
      .toMatchObject({ kind: 'failure', operation: 'reversal:credit_pack' });
  });
});

describe('dispatcher', () => {
  it('regression: an unknown event type is acknowledged and ignored', async () => {
    const out = await dispatchWebhookEvent(ctx({ type: 'something.new' }));
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: false } });
    expect(mocks.handleWebhookEvent).not.toHaveBeenCalled();
  });

  it('regression: a prototype key is not an event type', async () => {
    const out = await dispatchWebhookEvent(ctx({ type: 'constructor' }));
    expect(out).toEqual({ kind: 'json', body: { received: true, processed: false } });
  });

  it('runs every handler of an entry in order and answers with the first outcome', async () => {
    const calls: string[] = [];
    const first: WebhookHandler = async () => { calls.push('first'); return { kind: 'json', body: { from: 'first' } }; };
    const second: WebhookHandler = async () => { calls.push('second'); return { kind: 'json', body: { from: 'second' } }; };
    const silent: WebhookHandler = async () => { calls.push('silent'); return undefined; };
    const out = await dispatchWebhookEvent(ctx({ type: 'invoice.paid' }), { 'invoice.paid': [first, second, silent] });
    expect(calls).toEqual(['first', 'second', 'silent']);
    expect(out).toEqual({ kind: 'json', body: { from: 'first' } });
  });

  it('a failure stops the chain and is the answer', async () => {
    const fail: WebhookHandler = async () => ({ kind: 'failure', message: 'm', cause: 1, operation: 'o', logMessage: 'l' });
    const never = vi.fn(async () => undefined);
    const out = await dispatchWebhookEvent(ctx({ type: 'invoice.paid' }), { 'invoice.paid': [fail, never] });
    expect(out.kind).toBe('failure');
    expect(never).not.toHaveBeenCalled();
  });

  it('handlers that give no answer default to processed true', async () => {
    const silent: WebhookHandler = async () => undefined;
    expect(await dispatchWebhookEvent(ctx({ type: 'invoice.paid' }), { 'invoice.paid': [silent] }))
      .toEqual({ kind: 'json', body: { received: true, processed: true } });
  });
});
