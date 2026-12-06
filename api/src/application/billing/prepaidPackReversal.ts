/**
 * TAKING A PACK BACK when its money went back to the buyer (a full refund or a lost dispute).
 *
 * The inverse of `completePrepaidPack`: the pack the payment bought is clawed back from the same
 * wallet as ONE `refund` entry, keyed on the original credit's reference, so a redelivered
 * webhook claws back once. The entry is the whole pack, not "what is left of it": the money
 * is gone whether or not the units were spent, and a wallet driven below zero is how the
 * platform stops serving paid usage on money it no longer holds. The wallet's gate reads a
 * balance below the call's price as exhausted, so a negative balance blocks every paid call
 * until a top-up lifts it; Auto skips the gate and keeps working.
 *
 * Which products claw back is data (`reversesOnRefund` on the product); this module knows no
 * wallet by name.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { signedTenantId } from '../../infrastructure/payment/signedTenantId';
import { findPrepaidPack } from './prepaidPacks';
import type { PrepaidPackProduct } from './prepaidPackProduct';

/** The idempotency key of a pack's clawback: its credit's reference plus `:reversal`. */
export const packReversalReference = (product: PrepaidPackProduct, paymentRef: string): string =>
  `${product.creditReference({ checkoutSessionId: '', paymentRef })}:reversal`;

/**
 * The `PURCHASE_REVERSERS` row of a product. Null when the signed metadata names no tenant, pack
 * or payment (unretryable — acknowledged), otherwise whether this call wrote the clawback.
 */
export function prepaidPackReverser(product: PrepaidPackProduct) {
  return async (
    db: Db,
    env: Env,
    input: { metadata: Record<string, string>; paymentRef?: string },
  ): Promise<boolean | null> => {
    const tenantId = signedTenantId(input.metadata, 'tenantId');
    const packId = input.metadata.packId;
    if (!tenantId || !packId || !input.paymentRef) return null;
    const pack = await findPrepaidPack(product, env, db, packId);
    if (!pack) return null;
    return product.wallet.debit(db, env, {
      tenantId,
      amount: pack.units,
      reference: packReversalReference(product, input.paymentRef),
      memo: `Refund — ${product.memo(pack)}`,
      metadata: { packId: pack.id, paymentRef: input.paymentRef, kind: 'reversal' },
      entryKind: 'refund',
    });
  };
}
