import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { verifyPaidCheckout, assertCovers } from '../finance/verifiedCheckout';
import { ListingError } from './creationListings';

export const AGENT_PURCHASE_KIND = 'workforce_agent';
export const KNOWLEDGE_PURCHASE_KIND = 'knowledge_listing';

const refuse = (message: string, status: 400 | 403 | 404) => new ListingError(message, status);

/** Verify the buyer and product before loading it. Check the current price before granting ownership. */
export async function verifiedListing<T extends { priceCents: number }>(
  db: Db, env: Env, input: { tenantId: number; buyerUserId: string; checkoutSessionId: string },
  purchaseKind: typeof AGENT_PURCHASE_KIND | typeof KNOWLEDGE_PURCHASE_KIND,
  load: (db: Db, id: string) => Promise<T | null | undefined>,
) {
  const isAgent = purchaseKind === AGENT_PURCHASE_KIND;
  const verified = await verifyPaidCheckout(env, {
    checkoutSessionId: input.checkoutSessionId, purchaseKind,
    owner: { buyerTenantId: input.tenantId },
    messages: {
      notConfigured: 'Payments are not configured on this deployment',
      notFound: 'That checkout could not be found',
      notPaid: 'That checkout has not been paid',
      wrongKind: isAgent ? 'That checkout was not for a marketplace agent' : 'That checkout was not for a knowledge listing',
      notYours: 'That checkout belongs to someone else',
    },
    refuse,
  });
  const id = isAgent ? verified.metadata.agentId : verified.metadata.listingId;
  if (!id) throw new ListingError(isAgent ? 'That checkout names no agent' : 'That checkout names no listing', 400);
  const item = await load(db, id);
  if (!item) throw new ListingError(isAgent ? 'Agent not found' : 'Listing not found', 404);
  assertCovers(verified, item.priceCents, isAgent ? 'The payment does not cover this agent' : 'The payment does not cover this listing', refuse);
  return {
    item,
    purchase: {
      tenantId: input.tenantId,
      buyerUserId: input.buyerUserId,
      priceCents: item.priceCents,
      provider: 'stripe' as const,
      externalRef: verified.paymentRef,
    },
  };
}
