import { computeCostMillicents } from '@builderforce/spend-contract';
import type { LlmUsage } from './LlmProxyService';
import type { UsageSavings } from './usageRowTypes';

/** The cache-tier multipliers and the per-call cost rule (millicents, cache tiers
 *  discounted, 0 for an unpriced model) are the shared cost rule in
 *  `@builderforce/spend-contract` — a device prices its own calls with the same one. */
export { CACHE_CREATION_MULTIPLIER, CACHE_READ_MULTIPLIER, computeCostMillicents } from '@builderforce/spend-contract';

/** Provider batch APIs (Anthropic Message Batches, OpenAI Batch) bill every token tier at
 *  half the synchronous rate. Applied to the catalog price, so the cache multipliers above
 *  still split the discounted input price. */
export const BATCH_PRICE_MULTIPLIER = 0.5;

/** How a call was billed by its provider: the ordinary synchronous rate, or the batch rate. */
export type UsagePricingTier = 'standard' | 'batch';

/** The per-token prices a call is billed at for its pricing tier. Pure. */
export function pricingForTier(
  pricing: { prompt: number; completion: number } | undefined,
  tier: UsagePricingTier | null | undefined,
): { prompt: number; completion: number } | undefined {
  if (!pricing || tier !== 'batch') return pricing;
  return { prompt: pricing.prompt * BATCH_PRICE_MULTIPLIER, completion: pricing.completion * BATCH_PRICE_MULTIPLIER };
}

/** Final ledger cost rule: a tenant-funded (BYO) call carries no token cost. */
export function computeRecordedCostMillicents(
  pricing: { prompt: number; completion: number } | undefined,
  usage: LlmUsage,
  byo: boolean,
): number {
  return byo ? 0 : computeCostMillicents(pricing, usage);
}

/** NET list-price value of a row's savings, in millicents: what the saved tokens would
 *  have cost minus what recall added. Zero when the model has no catalog price. */
export function computeSavedCostMillicents(
  pricing: { prompt: number; completion: number } | undefined,
  savings: UsageSavings | null,
): number {
  if (!pricing || !savings) return 0;
  const saved = computeCostMillicents(pricing, {
    promptTokens: savings.savedPromptTokens,
    completionTokens: savings.savedCompletionTokens ?? 0,
    totalTokens: savings.savedPromptTokens + (savings.savedCompletionTokens ?? 0),
  });
  const overhead = computeCostMillicents(pricing, {
    promptTokens: savings.recallPromptTokens ?? 0,
    completionTokens: 0,
    totalTokens: savings.recallPromptTokens ?? 0,
  });
  return saved - overhead;
}
