import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const { completeAgentCheckout, completeKnowledgeCheckout, completeVoiceCheckout, completeListingCheckout } = vi.hoisted(() => ({
  completeAgentCheckout: vi.fn(),
  completeKnowledgeCheckout: vi.fn(),
  completeVoiceCheckout: vi.fn(),
  completeListingCheckout: vi.fn(),
}));

vi.mock('../marketplace/agentCommerce', () => ({ AGENT_PURCHASE_KIND: 'agent_purchase', completeAgentCheckout }));
vi.mock('../knowledge/knowledgeCommerce', () => ({ KNOWLEDGE_PURCHASE_KIND: 'knowledge_purchase', completeKnowledgeCheckout }));
vi.mock('../studio/voiceCommerce', () => ({
  VOICE_PURCHASE_KIND: 'voice_purchase', completeVoiceCheckout, reverseVoicePurchase: vi.fn(),
}));
vi.mock('../marketplace/listingCommerce', () => ({
  MARKETPLACE_LISTING_KIND: 'marketplace_listing', completeListingCheckout, recordMarketplaceListingEvent: vi.fn(),
}));
vi.mock('../marketplace/skillCommerce', () => ({ SKILL_PURCHASE_KIND: 'skill_purchase', completeSkillCheckout: vi.fn() }));
// The wallet-pack products (comms, Spawn, replay) settle through `prepaidPacks`, covered by
// `prepaidPacks.test.ts`; this file is about the per-kind metadata settlers.
vi.mock('./prepaidPackProducts', () => ({ PREPAID_PACK_PRODUCTS: [] }));
vi.mock('../spawn/spawnMembership', () => ({ SPAWN_PLAN_KIND: 'spawn_plan', recordSpawnPlanEvent: vi.fn() }));
vi.mock('../commerce/replayPackSettlement', () => ({
  REPLAY_PACK_ORDER_PREFIX: 'rp-', refundReplayPackOrder: vi.fn(),
}));
vi.mock('../finance/receivables', () => ({ TENANT_INVOICE_KIND: 'tenant_invoice', settleInvoiceCheckout: vi.fn() }));
vi.mock('../tenant/businessPhoneSubscription', () => ({ recordBusinessPhoneEvent: vi.fn() }));
vi.mock('../tenant/managedAgentHostSubscription', () => ({
  recordManagedAgentHostEvent: vi.fn(), MANAGED_AGENT_HOST_KIND: 'managed_agent_host',
}));
vi.mock('../tenant/managedAgentHostProvision', () => ({ deprovisionOccupyingManagedAgentHosts: vi.fn() }));
vi.mock('../tenant/managedAgentHostRuntime', () => ({ managedAgentHostContainerRuntime: vi.fn() }));

import { oneOffSettlerFor, purchaseReverserFor } from './purchaseRegistry';

const db = {} as Db;
const env = {} as Env;

beforeEach(() => vi.clearAllMocks());

describe('regression: forged signed-metadata tenantId is rejected by every one-off settler', () => {
  const FORGED = ['abc', '-5', '1.5', '0', ''];

  it.each(FORGED)('agent settler ignores buyerTenantId=%j', async (forged) => {
    const settle = oneOffSettlerFor('agent_purchase')!;
    const result = await settle(db, env, {
      checkoutSessionId: 'cs_1', metadata: { buyerTenantId: forged, buyerUserId: 'u1' },
    });
    expect(result).toBeNull();
    expect(completeAgentCheckout).not.toHaveBeenCalled();
  });

  it.each(FORGED)('knowledge settler ignores buyerTenantId=%j', async (forged) => {
    const settle = oneOffSettlerFor('knowledge_purchase')!;
    expect(await settle(db, env, {
      checkoutSessionId: 'cs_1', metadata: { buyerTenantId: forged, buyerUserId: 'u1' },
    })).toBeNull();
    expect(completeKnowledgeCheckout).not.toHaveBeenCalled();
  });

  it.each(FORGED)('voice settler ignores buyerTenantId=%j', async (forged) => {
    const settle = oneOffSettlerFor('voice_purchase')!;
    expect(await settle(db, env, {
      checkoutSessionId: 'cs_1', metadata: { buyerTenantId: forged, buyerUserId: 'u1' },
    })).toBeNull();
    expect(completeVoiceCheckout).not.toHaveBeenCalled();
  });

  it.each(FORGED)('listing settler ignores tenantId=%j', async (forged) => {
    const settle = oneOffSettlerFor('marketplace_listing')!;
    expect(await settle(db, env, {
      checkoutSessionId: 'cs_1', metadata: { tenantId: forged, buyerRef: 'u1' },
    })).toBeNull();
    expect(completeListingCheckout).not.toHaveBeenCalled();
  });

  it('voice reverser ignores a forged buyerTenantId', async () => {
    const reverse = purchaseReverserFor('voice_purchase')!;
    expect(await reverse(db, env, { metadata: { buyerTenantId: '-1', cloneId: '3' } })).toBeNull();
  });

  it('a well-formed tenantId still settles', async () => {
    completeAgentCheckout.mockResolvedValue({});
    const settle = oneOffSettlerFor('agent_purchase')!;
    expect(await settle(db, env, {
      checkoutSessionId: 'cs_1', metadata: { buyerTenantId: '42', buyerUserId: 'u1' },
    })).toBe(true);
    expect(completeAgentCheckout).toHaveBeenCalledWith(db, env, { tenantId: 42, buyerUserId: 'u1', checkoutSessionId: 'cs_1' });
  });
});
