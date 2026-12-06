import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ grantPlanCredits: vi.fn() }));

vi.mock('../../../credits/planCreditGrant', () => ({ grantPlanCredits: mocks.grantPlanCredits }));

import { grantPlanCreditsHandler } from './planCreditGrant';
import { PAYMENT_WEBHOOK_HANDLERS } from '../webhookEventRegistry';
import type { WebhookHandlerContext } from '../types';

const tenantRow = { id: 7, plan: 'teams', billingStatus: 'active', trialEndsAt: null, seatCount: 4 };

function ctx(event: Record<string, unknown>, rows: unknown[] = [tenantRow]): WebhookHandlerContext {
  const chain = { from: () => chain, where: () => chain, limit: async () => rows };
  return {
    event: {
      type: 'subscription.invoice_paid', externalCustomerId: 'cus_1', externalSubscriptionId: 'sub_1',
      invoiceId: 'in_1', periodStart: '2026-12-06T00:00:00.000Z', periodEnd: '2027-01-06T00:00:00.000Z', raw: {}, ...event,
    } as never,
    env: {} as never,
    db: () => ({ select: () => chain }) as never,
    paymentProvider: {} as never,
    tenantService: {} as never,
  };
}

beforeEach(() => mocks.grantPlanCredits.mockReset().mockResolvedValue({ granted: true, credits: 1 }));

describe('grantPlanCreditsHandler', () => {
  it('is the registered handler of subscription.invoice_paid', () => {
    expect(PAYMENT_WEBHOOK_HANDLERS['subscription.invoice_paid']).toEqual([grantPlanCreditsHandler]);
  });

  it('grants for the tenant behind the customer, sized by event seats, expiring at the period end', async () => {
    const outcome = await grantPlanCreditsHandler(ctx({ seats: 2 }));
    expect(outcome).toEqual({ kind: 'json', body: { received: true, processed: true } });
    expect(mocks.grantPlanCredits).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      tenantId: 7, plan: 'teams', seats: 2, invoiceId: 'in_1', periodEnd: new Date('2027-01-06T00:00:00.000Z'),
    });
  });

  it('falls back to the tenant seat count when the invoice names none', async () => {
    await grantPlanCreditsHandler(ctx({}));
    expect(mocks.grantPlanCredits.mock.calls[0]![2]).toMatchObject({ seats: 4 });
  });

  it('a replay (already granted) is acknowledged as not processed, not failed', async () => {
    mocks.grantPlanCredits.mockResolvedValue({ granted: false, credits: 1, reason: 'already_granted' });
    expect(await grantPlanCreditsHandler(ctx({}))).toEqual({ kind: 'json', body: { received: true, processed: false } });
  });

  it('an unknown customer is acknowledged and grants nothing', async () => {
    expect(await grantPlanCreditsHandler(ctx({}, []))).toEqual({ kind: 'json', body: { received: true, processed: false } });
    expect(mocks.grantPlanCredits).not.toHaveBeenCalled();
  });

  it('answers a failure (so Stripe redelivers) when the grant throws or the plan has no allowance yet', async () => {
    mocks.grantPlanCredits.mockRejectedValueOnce(new Error('ledger down'));
    expect(await grantPlanCreditsHandler(ctx({}))).toMatchObject({ kind: 'failure', operation: 'grantPlanCredits' });
    mocks.grantPlanCredits.mockResolvedValueOnce({ granted: false, credits: 0, reason: 'no_allowance' });
    expect(await grantPlanCreditsHandler(ctx({}))).toMatchObject({ kind: 'failure' });
  });

  it('an unlimited plan is acknowledged, not failed', async () => {
    mocks.grantPlanCredits.mockResolvedValue({ granted: false, credits: 0, reason: 'unlimited' });
    expect(await grantPlanCreditsHandler(ctx({}))).toEqual({ kind: 'json', body: { received: true, processed: false } });
  });
});
