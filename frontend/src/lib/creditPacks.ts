import { fetchSpawnPrices, startSpawnTokens } from '@/lib/spawn/spawnApi';
import type { PrepaidPackDto } from '@/lib/prepaidPacks';

/**
 * The AI-credit packs, through the ONE prepaid-pack flow (`api/.../billing/prepaidPacks.ts`).
 * The credit wallet is the Spawn wallet (§2.1 "one wallet"), so the pack list and its hosted
 * checkout are the existing Spawn endpoints; `units` is credits. The caller navigates to the
 * returned checkout URL — nothing here takes a card.
 */
export async function fetchCreditPacks(): Promise<PrepaidPackDto[]> {
  const prices = await fetchSpawnPrices();
  return prices.packs.map((pack) => ({ id: pack.id, amountCents: pack.cents, units: pack.tokens }));
}

/** Opens hosted checkout for a pack and returns its URL. */
export function startCreditPackCheckout(packId: string): Promise<string> {
  return startSpawnTokens(packId);
}
