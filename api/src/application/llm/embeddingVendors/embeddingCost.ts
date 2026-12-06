/**
 * WHAT AN EMBEDDINGS CALL COSTS — the vendor cost recorded on its usage row, which the credit
 * debit turns into credits (`chargeFor`), exactly as for a chat call.
 *
 * Embedding models are input-only. Most of them are not in the chat price book (it lists chat
 * models), so left to the usage writer's default lookup a paid embedder (Voyage, OpenAI) priced
 * at zero and cost the tenant nothing. Each catalog entry therefore declares its own input rate;
 * a free tier (Cloudflare Workers AI, the free Nemotron model) declares 0 and debits nothing.
 * A model with no declared rate returns `undefined`, and the writer prices it from the price
 * book as before.
 */
import { computeCostMillicents } from '@builderforce/spend-contract';
import { openRouterEmbeddingModule } from './openrouter';
import { voyageEmbeddingModule } from './voyage';
import { cloudflareEmbeddingModule } from './cloudflare';
import type { EmbeddingVendorModelEntry } from './types';

const CATALOGS: ReadonlyArray<ReadonlyArray<EmbeddingVendorModelEntry>> = [
  openRouterEmbeddingModule.catalog,
  voyageEmbeddingModule.catalog,
  cloudflareEmbeddingModule.catalog,
];

function entryOf(model: string): EmbeddingVendorModelEntry | undefined {
  for (const catalog of CATALOGS) {
    const hit = catalog.find((entry) => entry.id === model);
    if (hit) return hit;
  }
  return undefined;
}

/** Vendor cost of embedding `promptTokens` with `model`, in millicents; undefined = not declared here. */
export function embeddingCostMillicents(model: string, promptTokens: number): number | undefined {
  const rate = entryOf(model)?.inputUsdPerMillionTokens;
  if (rate === undefined) return undefined;
  if (rate <= 0) return 0;
  return computeCostMillicents(
    { prompt: rate / 1_000_000, completion: 0 },
    { promptTokens, completionTokens: 0, totalTokens: promptTokens },
  );
}
