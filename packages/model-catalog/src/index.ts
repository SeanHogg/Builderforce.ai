/**
 * `@builderforce/model-catalog` — the catalog vocabulary shared by every routing host
 * (the Worker gateway, the editor, the on-prem runtime, the browser).
 *
 * Owns the words, not the model data: tier (and THE tier rule), price (with its
 * long-context tiers, `priceTiers.ts`), residency and the CatalogView port. Each host keeps its own registry and binds it to the port. The two
 * tables it does own are ones every host must agree on word for word: the BYO provider
 * list (`providers.ts`) and Anthropic's release line (`anthropic.ts`) — plus the account's
 * cloud funding order (`cloudOrder.ts`), the free tier vs connected providers — and the
 * per-role model ladders (`roleLadders.ts`) plan, review and code turns are ordered by. It also
 * owns the PriceBook port (`priceBook.ts`) and the release's bundled price snapshot
 * (`snapshotPriceBook.ts`) a device prices its own calls with. Pure and I/O-free.
 */

export {
  AGENTIC_TIERS,
  MODEL_TIERS,
  UNKNOWN_TIER_RANK,
  isAgenticTier,
  isFreeModelId,
  isModelTier,
  resolveModelTier,
  tierForPrice,
  tierRank,
  type ListingTier,
  type ModelTier,
} from './tier.js';
export {
  TOKENS_PER_MILLION,
  ZERO_PRICE,
  estimateCostUsd,
  isFreePrice,
  lowestTierBoundary,
  perMillionToPerToken,
  perTokenToPerMillion,
  rateForInput,
  type ModelPrice,
  type PriceTier,
} from './price.js';
export { PRICE_TIERS, priceTierBoundary, priceTierFamily, priceTiersFor, withPriceTiers } from './priceTiers.js';
export {
  EMPTY_PRICE_BOOK,
  catalogPriceId,
  directCatalogId,
  listPriceOf,
  priceBookFromPrices,
  priceForUsage,
  tieredPriceOf,
  withoutRoutePrefix,
  type PriceBook,
  type RoutePrefix,
} from './priceBook.js';
export { snapshotPriceBook } from './snapshotPriceBook.js';
export { nativeModelId } from './modelId.js';
export {
  PLANNING_INPUT_SHARE,
  PLANNING_REFERENCE_MODELS,
  blendedPerMillion,
  planningPerMillion,
  type PlanningClass,
} from './planningPrice.js';
export { isWeakerModel } from './weakerModel.js';
export { isPremiumModelSelection, type PremiumSelectionFacts } from './premium.js';
export { residencyOf, type CatalogView, type ModelResidency } from './view.js';
export { bestLadderRank, ladderModelId, ladderRankOf } from './roleLadders.js';
export {
  LLM_PROVIDERS,
  LLM_PROVIDER_INFO,
  isLlmProvider,
  llmProviderInfo,
  supportsSubscription,
  isSubscriptionSignInUrl,
  type LlmLocalRuntimeHints,
  type LlmProvider,
  type LlmProviderCredential,
  type LlmProviderInfo,
  type LlmProviderSubscriptionGrant,
} from './providers.js';
export {
  ANTHROPIC_FAMILIES,
  ANTHROPIC_RELEASES,
  anthropicFamilyAliases,
  anthropicModelId,
  anthropicModelIdsSince,
  currentAnthropicModelId,
  olderAnthropicTemplateIds,
  parseAnthropicModelId,
  resolveAnthropicShortAlias,
  supersededAnthropicModelIds,
  type AnthropicFamily,
  type ParsedAnthropicId,
} from './anthropic.js';
export { UNLISTED_ANTHROPIC_MAX_OUTPUT_TOKENS, maxOutputTokensOf } from './maxOutput.js';
export { CLOUD_ORDERS, cleanByoVendors, orderedByo, isCloudOrder, type CloudOrder } from './cloudOrder.js';
export { MAX_FAILOVER_MODELS, cleanFailoverModelIds } from './failoverModels.js';
export { DEFAULT_MODELS, defaultModelFor, type DefaultModelRole } from './defaultModels.js';

export { KIMI_CODE_PRO, KIMI_CODE_PRO_HIGHSPEED, MOONSHOT_PRO, currentKimiCodeModel } from './kimi.js';
