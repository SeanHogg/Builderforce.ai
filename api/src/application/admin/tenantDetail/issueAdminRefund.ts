/**
 * A SUPERADMIN REFUNDS A WORKSPACE'S PAYMENT.
 *
 * Order matters, and each step is a refusal before money moves:
 *  1. read the payment back from the processor (never trust the client's amount or ownership);
 *  2. it must be THIS workspace's (`paymentBelongsToTenant`) — another tenant's charge is refused;
 *  3. it must be refundable, and the amount ≤ what is left to refund (default: all of it);
 *  4. the admin audit row is written BEFORE the processor call, so a refund can never exist
 *     without its trail (a failed call leaves a `REFUND_FAILED` row beside it); the row's id is
 *     derived from the event and the refund's idempotency key, so a double-submit (same nonce)
 *     writes ONE row per event, even when both submits race;
 *  5. the refund is keyed on tenant + payment + amount + the dialog's nonce, so a double-click
 *     (same nonce) is one refund at the processor.
 *
 * The ledger is NOT touched here: the processor's `charge.refunded` webhook reverses what the
 * payment granted (pro rata for a partial refund — `prepaidPackReversal.ts`, `planCreditReversal.ts`),
 * so an admin refund and a dashboard refund take exactly one path.
 */
import type { AdminRefundErrorCode, AdminRefundRequest, AdminRefundResult } from '@builderforce/operations-contract';
import { StatusError } from '../../../domain/shared/errors';
import { writeAdminAudit } from '../../../infrastructure/audit/adminAudit';
import type { Db } from '../../../infrastructure/database/connection';
import { derivedIdempotencyKey } from '../../../infrastructure/payment/stripeHttp';
import type { TenantPaymentsGateway } from '../../../infrastructure/payment/stripeTenantPayments';
import { paymentBelongsToTenant, type TenantPaymentIdentity } from './tenantPaymentIdentity';

export const REFUND_ISSUED_AUDIT = 'REFUND_ISSUED';
export const REFUND_FAILED_AUDIT = 'REFUND_FAILED';

export class AdminRefundError extends StatusError<400 | 403 | 404 | 503> {
  constructor(readonly code: AdminRefundErrorCode, status: 400 | 403 | 404 | 503) {
    super(code, status, { fields: { code } });
    this.name = 'AdminRefundError';
  }
}

export interface AdminRefundDeps {
  identity: TenantPaymentIdentity | null;
  gateway: TenantPaymentsGateway | null;
  actorUserId: string | null;
  /** Writes one audit row per (event, idempotencyKey): a repeat under the same key is a no-op. */
  audit(event: string, metadata: Record<string, unknown>, idempotencyKey: string): Promise<void>;
}

/** The audit row id of one refund event: a UUID-shaped digest of the event and the refund's idempotency key. */
export async function adminRefundAuditId(event: string, idempotencyKey: string): Promise<string> {
  const hex = (await derivedIdempotencyKey('admin-refund-audit', `${event}:${idempotencyKey}`)).slice(-32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** `AdminRefundDeps.audit` on the admin audit log: attributed to the acting admin and the refunded workspace. */
export const adminRefundAudit = (db: Db, actorUserId: string | null, tenantId: number, ipAddress: string | null): AdminRefundDeps['audit'] =>
  async (event, metadata, idempotencyKey) => writeAdminAudit(db, event, actorUserId, {
    id: await adminRefundAuditId(event, idempotencyKey), onceById: true, tenantId, metadata, ipAddress,
  });

/** The refund's idempotency key: the same tenant, payment, amount and dialog nonce are the same refund. */
export const adminRefundIdempotencyKey = (tenantId: number, paymentRef: string, amountCents: number, nonce: string): Promise<string> =>
  derivedIdempotencyKey('admin-refund', `${tenantId}:${paymentRef}:${amountCents}:${nonce}`);

export async function issueAdminRefund(deps: AdminRefundDeps, request: AdminRefundRequest): Promise<AdminRefundResult> {
  const { identity, gateway } = deps;
  if (!gateway) throw new AdminRefundError('payments_unavailable', 503);
  if (!identity) throw new AdminRefundError('payment_not_found', 404);

  const payment = await gateway.retrievePayment(request.paymentRef);
  if (!payment) throw new AdminRefundError('payment_not_found', 404);
  if (!paymentBelongsToTenant(payment, identity)) throw new AdminRefundError('payment_not_owned', 403);
  const remaining = payment.amountCents - payment.amountRefundedCents;
  if (payment.status !== 'succeeded' || payment.disputed || remaining <= 0) throw new AdminRefundError('not_refundable', 400);

  const amountCents = request.amountCents ?? remaining;
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new AdminRefundError('invalid_amount', 400);
  if (amountCents > remaining) throw new AdminRefundError('amount_exceeds_refundable', 400);

  const trail = {
    paymentRef: payment.paymentRef,
    chargeId: payment.chargeId,
    amountCents,
    remainingBeforeCents: remaining,
    reason: request.reason,
    nonce: request.nonce,
    actorUserId: deps.actorUserId,
  };
  const idempotencyKey = await adminRefundIdempotencyKey(identity.tenantId, payment.paymentRef, amountCents, request.nonce);
  await deps.audit(REFUND_ISSUED_AUDIT, trail, idempotencyKey);

  try {
    const refund = await gateway.refund({
      paymentRef: payment.paymentRef,
      amountCents,
      reason: request.reason,
      metadata: { tenantId: String(identity.tenantId), actorUserId: deps.actorUserId ?? '' },
      idempotencyKey,
    });
    return { refundId: refund.refundId, status: refund.status, amountCents: refund.amountCents || amountCents, paymentRef: payment.paymentRef };
  } catch (error) {
    await deps.audit(REFUND_FAILED_AUDIT, { ...trail, error: error instanceof Error ? error.message : String(error) }, idempotencyKey);
    throw error;
  }
}
