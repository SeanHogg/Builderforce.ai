/**
 * TAKING A PACK BACK when its money went back to the buyer (a refund — full or partial — or a lost dispute).
 *
 * The inverse of `completePrepaidPack`: what the payment bought is clawed back from the same
 * wallet as `refund` entries keyed on the original credit's reference. The clawback is the
 * pack, not "what is left of it": the money is gone whether or not the units were spent, and a
 * wallet driven below zero is how the platform stops serving paid usage on money it no longer
 * holds. The wallet's gate reads a balance below the call's price as exhausted, so a negative
 * balance blocks every paid call until a top-up lifts it; Auto skips the gate and keeps working.
 *
 * A REFUND reverses per refund OBJECT: each distinct refund takes its own pro-rata share
 * (`refundClawbackSteps` in spend-contract — the rule the admin refund dialog previews) under its own key
 * (`…:reversal:<refund id>`). Every amount is a pure function of the event — no "reversed so far"
 * read — so the ledger's unique reference makes a redelivered, concurrent or out-of-order event a
 * no-op, and the total can never exceed the sum of the distinct refunds. Rounding down per refund
 * leaves a remainder that the FULL refund lands under the original `…:reversal` key; a full
 * reversal written before partials existed (that key already present) means nothing more is taken.
 * A lost dispute (or a full refund whose refunds are unknown) takes what earlier reversals left.
 *
 * Which products claw back is data (`reversesOnRefund` on the product); this module knows no
 * wallet by name.
 */
import { and, eq, sql } from 'drizzle-orm';
import { refundClawbackSteps, type RefundProgress } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ledgerEntries } from '../../infrastructure/database/schema';
import { signedTenantId } from '../../infrastructure/payment/signedTenantId';
import { findPrepaidPack } from './prepaidPacks';
import type { PrepaidPackProduct } from './prepaidPackProduct';

/** The idempotency key of a pack's (full) clawback: its credit's reference plus `:reversal`. */
export const packReversalReference = (product: PrepaidPackProduct, paymentRef: string): string =>
  `${product.creditReference({ checkoutSessionId: '', paymentRef })}:reversal`;

/** What earlier reversals of one payment took: every refund entry under the base key, and whether the full (base) key is among them. */
async function reversedSoFar(db: Db, tenantId: number, baseReference: string): Promise<{ units: number; full: boolean }> {
  const [row] = await db
    .select({
      total: sql<string>`coalesce(-sum(${ledgerEntries.amount}), 0)`,
      full: sql<string>`count(*) filter (where ${ledgerEntries.reference} = ${baseReference})`,
    })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.entryKind, 'refund'),
      sql`left(${ledgerEntries.reference}, ${baseReference.length}) = ${baseReference}`,
    ));
  return { units: Math.max(0, Math.round(Number(row?.total ?? 0))), full: Number(row?.full ?? 0) > 0 };
}

/**
 * The `PURCHASE_REVERSERS` row of a product. Null when the signed metadata names no tenant, pack
 * or payment (unretryable — acknowledged), otherwise whether this call wrote a clawback.
 */
export function prepaidPackReverser(product: PrepaidPackProduct) {
  return async (
    db: Db,
    env: Env,
    input: { metadata: Record<string, string>; paymentRef?: string; refundProgress?: RefundProgress },
  ): Promise<boolean | null> => {
    const tenantId = signedTenantId(input.metadata, 'tenantId');
    const packId = input.metadata.packId;
    if (!tenantId || !packId || !input.paymentRef) return null;
    const pack = await findPrepaidPack(product, env, db, packId);
    if (!pack) return null;
    const baseReference = packReversalReference(product, input.paymentRef);
    const earlier = await reversedSoFar(db, tenantId, baseReference);
    if (earlier.full) return false; // includes a full reversal written before per-refund keys
    const refund = input.refundProgress;
    const steps = refundClawbackSteps(pack.units, baseReference, refund ?? earlier.units);
    let wrote = false;
    for (const step of steps) {
      wrote = await product.wallet.debit(db, env, {
        tenantId,
        amount: step.amount,
        reference: step.reference,
        memo: `Refund — ${product.memo(pack)}`,
        metadata: { packId: pack.id, paymentRef: input.paymentRef, kind: 'reversal', ...(refund ? { chargeCents: refund.chargeCents } : {}) },
        entryKind: 'refund',
      }) || wrote;
    }
    return wrote;
  };
}
