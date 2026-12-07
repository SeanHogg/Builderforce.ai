import { describe, expect, it, vi } from 'vitest';
import type { StripePaymentFacts, TenantPaymentsGateway } from '../../../infrastructure/payment/stripeTenantPayments';
import type { Db } from '../../../infrastructure/database/connection';
import { adminRefundAudit, adminRefundAuditId, adminRefundIdempotencyKey, issueAdminRefund, REFUND_FAILED_AUDIT, REFUND_ISSUED_AUDIT, type AdminRefundDeps } from './issueAdminRefund';

const payment = (over: Partial<StripePaymentFacts> = {}): StripePaymentFacts => ({
  chargeId: 'ch_1', paymentIntentId: 'pi_1', paymentRef: 'pi_1', customerId: 'cus_mine', amountCents: 2_000, amountRefundedCents: 0,
  currency: 'usd', status: 'succeeded', disputed: false, createdAt: '2026-12-01T00:00:00.000Z', description: null, invoiceId: null,
  metadata: {}, ...over,
});

function harness(found: StripePaymentFacts | null) {
  const order: string[] = [];
  const gateway: TenantPaymentsGateway = {
    listCharges: vi.fn(), listInvoices: vi.fn(),
    retrievePayment: vi.fn(async () => found),
    refund: vi.fn(async (input) => { order.push('stripe'); return { refundId: 're_1', status: 'succeeded', amountCents: input.amountCents ?? 0 }; }),
  };
  const audit = vi.fn(async (event: string) => { order.push(event); });
  const deps: AdminRefundDeps = { identity: { tenantId: 7, name: 'Acme', customerIds: ['cus_mine'] }, gateway, actorUserId: 'u_admin', audit };
  return { deps, gateway, audit, order };
}

const request = { paymentRef: 'pi_1', reason: 'requested_by_customer' as const, nonce: 'nonce-123456' };

describe('issueAdminRefund', () => {
  it("refuses another workspace's charge, before any audit or refund", async () => {
    const { deps, gateway, audit } = harness(payment({ customerId: 'cus_other', metadata: { tenantId: '8' } }));
    await expect(issueAdminRefund(deps, request)).rejects.toMatchObject({ code: 'payment_not_owned', status: 403 });
    expect(audit).not.toHaveBeenCalled();
    expect(gateway.refund).not.toHaveBeenCalled();
  });

  it('accepts a guest-checkout payment our checkout signed for this workspace', async () => {
    const { deps } = harness(payment({ customerId: null, metadata: { tenantId: '7' } }));
    await expect(issueAdminRefund(deps, request)).resolves.toMatchObject({ refundId: 're_1', amountCents: 2_000 });
  });

  it('refuses an amount above what is left to refund', async () => {
    const { deps, gateway } = harness(payment({ amountRefundedCents: 1_500 }));
    await expect(issueAdminRefund(deps, { ...request, amountCents: 501 })).rejects.toMatchObject({ code: 'amount_exceeds_refundable' });
    expect(gateway.refund).not.toHaveBeenCalled();
  });

  it('writes the audit row BEFORE the processor call, and defaults to the whole remaining amount', async () => {
    const { deps, gateway, order, audit } = harness(payment({ amountRefundedCents: 500 }));
    await issueAdminRefund(deps, request);
    expect(order).toEqual([REFUND_ISSUED_AUDIT, 'stripe']);
    expect(audit).toHaveBeenCalledWith(REFUND_ISSUED_AUDIT, expect.objectContaining({ amountCents: 1_500, paymentRef: 'pi_1', reason: 'requested_by_customer', actorUserId: 'u_admin' }), expect.any(String));
    expect(gateway.refund).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 1_500, metadata: { tenantId: '7', actorUserId: 'u_admin' } }));
  });

  it('leaves a failure row beside the intent when the processor refuses', async () => {
    const { deps, gateway, audit } = harness(payment());
    vi.mocked(gateway.refund).mockRejectedValueOnce(new Error('Stripe refund failed: nope'));
    await expect(issueAdminRefund(deps, request)).rejects.toThrow('nope');
    expect(audit.mock.calls.map((call) => call[0])).toEqual([REFUND_ISSUED_AUDIT, REFUND_FAILED_AUDIT]);
  });

  it('keys the refund on the nonce: the same dialog submit is the same key, a new nonce a new one', async () => {
    const a = await adminRefundIdempotencyKey(7, 'pi_1', 1_500, 'nonce-a');
    expect(await adminRefundIdempotencyKey(7, 'pi_1', 1_500, 'nonce-a')).toBe(a);
    expect(await adminRefundIdempotencyKey(7, 'pi_1', 1_500, 'nonce-b')).not.toBe(a);
    const { deps, gateway } = harness(payment());
    await issueAdminRefund(deps, request);
    await issueAdminRefund(deps, request);
    const keys = vi.mocked(gateway.refund).mock.calls.map((call) => call[0].idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });

  it('regression: a double-submit with the same nonce writes ONE audit row (the row id is keyed, the insert ignores a conflict)', async () => {
    // The audit table's primary key, as `ON CONFLICT (id) DO NOTHING` sees it.
    const rows = new Map<string, { event: string }>();
    const db = {
      insert: () => ({
        values: (row: { id: string; event: string }) => ({
          onConflictDoNothing: async () => { if (!rows.has(row.id)) rows.set(row.id, row); },
          then: (resolve: () => void, reject: (e: Error) => void) => (rows.has(row.id) ? reject(new Error('duplicate key')) : (rows.set(row.id, row), resolve())),
        }),
      }),
    } as unknown as Db;
    const { deps } = harness(payment());
    const audited = { ...deps, audit: adminRefundAudit(db, 'u_admin', 7, null) };
    await Promise.all([issueAdminRefund(audited, request), issueAdminRefund(audited, request)]);
    expect([...rows.values()].map((row) => row.event)).toEqual([REFUND_ISSUED_AUDIT]);
    const key = await adminRefundIdempotencyKey(7, 'pi_1', 2_000, request.nonce);
    expect(rows.has(await adminRefundAuditId(REFUND_ISSUED_AUDIT, key))).toBe(true);
    expect(await adminRefundAuditId(REFUND_FAILED_AUDIT, key)).not.toBe(await adminRefundAuditId(REFUND_ISSUED_AUDIT, key));
    // A new nonce is a new refund, and a new row.
    await issueAdminRefund(audited, { ...request, nonce: 'another' });
    expect(rows.size).toBe(2);
  });
});
