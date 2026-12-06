/**
 * REDEEMED POINTS BUY AI CREDITS.
 *
 * A points economy is only real if the points buy something. This platform's scarce resource
 * is inference, so a redemption is a `grant` of AI credits on the tenant's one credit wallet
 * (`credits/creditLedger.ts`) — the same balance the plan allowance and bought packs fill and
 * every paid call debits. There is no separate month-end reconcile and no cap lift: the credits
 * simply deplete as calls are charged.
 *
 * The redemption catalog still sizes a reward in model tokens (its SKU's token size); the
 * amount is converted ONCE, here, into the credit unit by `redeemedTokensToCredits`. The
 * `reference` is the redemption's own id, so a retried fulfilment cannot mint twice.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { grantCredits, redeemedTokensToCredits } from '../credits/creditLedger';

/** Grant the credits a redemption is worth. False when it was already granted (or is worth nothing). */
export async function grantAiCredits(
  db: Db, env: Env,
  input: { tenantId: number; tokens: number; reference: string; memo: string; metadata?: Record<string, unknown> },
): Promise<boolean> {
  const credits = redeemedTokensToCredits(input.tokens);
  if (credits <= 0) return false;
  return grantCredits(db, env, {
    tenantId: input.tenantId,
    credits,
    reference: input.reference,
    memo: input.memo,
    metadata: { ...input.metadata, kind: 'points', tokens: input.tokens },
  });
}
