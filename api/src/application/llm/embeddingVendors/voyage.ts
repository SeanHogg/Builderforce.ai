/**
 * Voyage AI embeddings vendor module — failover provider via the
 * OpenAI-compatible `/v1/embeddings` endpoint at api.voyageai.com. After the
 * primary OpenRouter attempts fail (endpoint outage, model removed, rate
 * limit), the embeddings cascade falls through here so vector workflows keep
 * working during a single-vendor outage.
 *
 * Authenticates with `VOYAGE_API_KEY`. Voyage's response envelope is OpenAI
 * shaped (`{ data: [{ embedding, index }], usage }`), so the shared parser
 * applies unchanged. Voyage uses its own model namespace (`voyage-3-lite`,
 * `voyage-3`, …) — when the candidate chain reaches Voyage with an OpenRouter
 * model id pinned, the registry substitutes `defaultModel`.
 */

import { openAIEmbeddingVendor, type EmbeddingVendorModelEntry } from './types';

const ENDPOINT = 'https://api.voyageai.com/v1/embeddings';

/**
 * Default Voyage model. `voyage-3-lite` is the cost-optimised general-purpose
 * embedder — a sensible failover for the free Nemotron primary. Caller can
 * override per-call via a `voyage/`-prefixed model id (see registry).
 */
export const DEFAULT_VOYAGE_EMBEDDING_MODEL = 'voyage-3-lite';

// Rates: https://docs.voyageai.com/docs/pricing (USD per 1M tokens) - checked 2026-12-09
const CATALOG: ReadonlyArray<EmbeddingVendorModelEntry> = [
  { id: 'voyage-3-lite', label: 'Voyage 3 Lite',  brand: 'Voyage AI', dimensions: 512, inputUsdPerMillionTokens: 0.02 },
  { id: 'voyage-3',      label: 'Voyage 3',       brand: 'Voyage AI', dimensions: 1024, inputUsdPerMillionTokens: 0.06 },
  { id: 'voyage-code-3', label: 'Voyage Code 3',  brand: 'Voyage AI', dimensions: 1024, inputUsdPerMillionTokens: 0.18 },
];

export const voyageEmbeddingModule = openAIEmbeddingVendor({
  id: 'voyage',
  endpoint: ENDPOINT,
  catalog: CATALOG,
  defaultModel: DEFAULT_VOYAGE_EMBEDDING_MODEL,
  apiKeyFrom: (env) => env.VOYAGE_API_KEY ?? null,
});
