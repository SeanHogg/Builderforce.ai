/**
 * WHO REFUNDS AN ORDER A SELF-SETTLED FLOW WROTE.
 *
 * The one refund route (`refundListingOrder`) hands an order whose number names a self-settled flow to
 * that flow's refunder, so a refund reverses what the flow granted — a recording pack's unused credits —
 * rather than revoking a marketplace licence it never sold.
 *
 * Apart from `purchaseRegistry`, which settles marketplace purchases and so depends on the marketplace
 * flows; the marketplace depends on this.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { REPLAY_PACK_ORDER_PREFIX, refundReplayPackOrder } from '../commerce/replayPackSettlement';

type OrderRefunder = (
  db: Db,
  env: Env,
  input: { tenantId: number; orderId: number; actorRef: string },
) => Promise<{ refundedCents: number }>;

/** Order-number prefix → the flow that refunds such an order. */
const ORDER_REFUNDERS: Readonly<Record<string, OrderRefunder>> = {
  [REPLAY_PACK_ORDER_PREFIX]: (db, env, input) => refundReplayPackOrder(db, env, input),
};

/** The refunder for an order a self-settled flow wrote, or null for a marketplace sale. */
export function orderRefunderFor(orderNumber: string | null | undefined): OrderRefunder | null {
  if (!orderNumber) return null;
  for (const [prefix, refunder] of Object.entries(ORDER_REFUNDERS)) {
    if (orderNumber.startsWith(prefix)) return refunder;
  }
  return null;
}
