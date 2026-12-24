/**
 * Vendor registry state — the module list and the indexes derived from it.
 *
 * Adding a new vendor: import its `VendorModule` and add it to `MODULES` (and
 * `MODULES_BY_ID`). The catalog/tier/cascade behavior is derived automatically.
 */

import { amazonBedrockModule } from '../amazonBedrock';
import { anthropicModule } from '../anthropic';
import { azureOpenAiModule } from '../azureOpenai';
import { cerebrasModule } from '../cerebras';
import { cloudflareModule } from '../cloudflare';
import { evermindModule } from '../evermind';
import { googleAiModule } from '../googleai';
import { nvidiaModule } from '../nvidia';
import { ollamaModule } from '../ollama';
import { ollamaLocalModule } from '../ollamaLocal';
import { freetokenModule } from '../freetoken';
import { bfiServeModule } from '../bfiServe';
import { openRouterModule } from '../openrouter';
import { openAiCodexModule } from '../openaiCodex';
import { xaiOAuthModule } from '../xaiOAuth';
import { openAICompatibleModules, openAICompatibleModulesById } from '../openaiCompatibleVendors';
import type { VendorId, VendorModelEntry, VendorModule } from '../types';

/**
 * Vendor priority for the cascade — fastest TTFT first, so that when keys are
 * bound for multiple vendors the free pool naturally lands sub-200ms Cerebras
 * entries at the top, Ollama Cloud next, NVIDIA NIM, then OpenRouter free
 * (highest variance, broadest coverage). `googleai` is intentionally last:
 * its catalog is all PREMIUM-tier and serves only as the proxy's last-resort
 * paid fallback, not as part of the free rotation. This order propagates into:
 *   - `autoRoutableModelsByTier(...)` → the FREE/PRO pool composition in LlmProxyService
 *   - `getCrossVendorFallbacks(...)` → the cross-vendor tail of each chain
 * Drives both Pool composition and Pool ordering with one source of truth.
 */
// `anthropicModule` sits last: it is `autoRoute: false` (never part of the FREE/PRO
// rotation), reachable only via the curated coding fallback chain or an explicit
// pin, so its position here does not affect auto-pool ordering.
// The OpenAI-compatible commercial vendors (openai/groq/deepseek/…) sit at the
// TAIL: every one is `autoRoute: false`, so their position never affects the
// auto-selected FREE/PRO pool ordering above — they only matter when a caller
// pins `<vendor>/<id>` explicitly. Appending them here brings the live, wired
// vendor count to 30+ (the "30+ model providers" marketing claim) without
// touching the tuned free/paid cascade. See openaiCompatibleVendors.ts.
export const MODULES: ReadonlyArray<VendorModule> = [
  cerebrasModule, ollamaModule, nvidiaModule, cloudflareModule, openRouterModule, googleAiModule, anthropicModule, openAiCodexModule, xaiOAuthModule,
  // `azure-openai`/`amazon-bedrock`/`ollama-local` are autoRoute:false (one
  // operator- or tenant-configured deployment/credential, explicit
  // `direct/<vendor>/<id>` pin only) — position never affects auto-selected
  // FREE/PRO pool ordering.
  azureOpenAiModule, amazonBedrockModule, ollamaLocalModule, freetokenModule, bfiServeModule,
  // `evermind` is autoRoute:false (explicit `evermind/<ref>` pin only), so its
  // position never affects the auto-selected FREE/PRO pool ordering.
  evermindModule,
  ...openAICompatibleModules,
];

export const MODULES_BY_ID: Record<VendorId, VendorModule> = {
  // Factory-built OpenAI-compatible commercial vendors first (spread, keyed by id);
  // the bespoke modules below are distinct ids, so nothing is overwritten.
  ...(openAICompatibleModulesById as Record<VendorId, VendorModule>),
  openrouter: openRouterModule,
  cerebras:   cerebrasModule,
  nvidia:     nvidiaModule,
  ollama:     ollamaModule,
  'ollama-local': ollamaLocalModule,
  freetoken:  freetokenModule,
  'bfi-serve': bfiServeModule,
  googleai:   googleAiModule,
  cloudflare: cloudflareModule,
  anthropic:  anthropicModule,
  'openai-codex': openAiCodexModule,
  'xai-oauth': xaiOAuthModule,
  evermind:   evermindModule,
  'azure-openai': azureOpenAiModule,
  'amazon-bedrock': amazonBedrockModule,
};

/** Used when a model id isn't in any vendor's catalog (treats as OpenRouter). */
export const DEFAULT_VENDOR: VendorId = 'openrouter';

export const INDEX: Map<string, { vendor: VendorId; entry: VendorModelEntry }> = new Map();
/** Per-vendor catalog lookup by the vendor's OWN (un-prefixed) id. Distinct from
 *  {@link INDEX}, which is keyed globally and lets two vendors that list the same id
 *  shadow each other — a per-candidate capability check must read the entry of the
 *  vendor it is actually about to call. */
export const CATALOG_BY_VENDOR: Map<VendorId, Map<string, VendorModelEntry>> = new Map();
for (const mod of MODULES) {
  const own = new Map<string, VendorModelEntry>();
  for (const entry of mod.catalog) {
    INDEX.set(entry.id, { vendor: mod.id, entry });
    own.set(entry.id, entry);
  }
  CATALOG_BY_VENDOR.set(mod.id, own);
}
