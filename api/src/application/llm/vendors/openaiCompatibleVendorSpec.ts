/**
 * The SHAPE of one OpenAI-compatible vendor spec and the ONE spec → {@link VendorModule}
 * builder. The spec DATA (the vendor list itself) lives in `openaiCompatibleVendors.ts`;
 * this file is the schema + expansion it is read through, split out so the data file
 * stays a scannable list.
 */

import { createOpenAICompatibleVendor } from './openaiCompatible';
import type { AiCapability, AiModelTier, VendorModule } from './types';

/**
 * Declarative spec for one OpenAI-compatible vendor. Kept as data so the list is
 * scannable and the count is obvious. `models` are `<TIER>:<id>` or a bare `<id>`,
 * expanded below into `VendorModelEntry`s (a bare id is STANDARD).
 *
 * The tier matters beyond labelling: a coding turn leads with the tenant's STRONGEST
 * connected model by catalog tier (`orderForRole`), so a vendor whose flagship sat at
 * the STANDARD default could never be told apart from its own flash model.
 */
export interface VendorSpec {
  id: Parameters<typeof createOpenAICompatibleVendor>[0]['id'];
  baseUrl: string;
  apiKeyEnv: Parameters<typeof createOpenAICompatibleVendor>[0]['apiKeyEnv'];
  brand: string;
  /** Sibling regional host tried when `baseUrl` REJECTS a credential — set only
   *  for providers running two platforms with non-interchangeable keys. */
  altBaseUrl?: string;
  /** Ordered sibling hosts for a provider running MORE than two platforms with
   *  non-interchangeable keys (Qwen: Token Plan, then Coding Plan). Tried in order
   *  after `baseUrl` rejects the credential. */
  altBaseUrls?: string[];
  /** Default catalog model ids (real, current). */
  models: string[];
  /** Declared shape capabilities per catalog id (see `VendorModelEntry.capabilities`).
   *  Declaring a model's set is also a statement of what it does NOT do: an entry that
   *  declares capabilities without `vision` is refused image input by the dispatcher
   *  (`capabilityGate.ts`). Leave a model out when its capabilities are not verified. */
  modelCapabilities?: Readonly<Record<string, readonly AiCapability[]>>;
  /** The vendor's flagship catalog ids (BARE — the `direct/<vendor>/` route prefix is
   *  added when the module is built). One declaration feeds every flagship list. */
  flagships?: { agentic: string; chat: string; gatedCoders?: readonly string[] };
  /** Override the OpenAI `max_tokens` field name (rare). */
  maxTokensField?: 'max_tokens' | 'max_completion_tokens';
  /** The provider chooses sampling per model: no temperature/top_p is sent. */
  providerSampling?: boolean;
  /** Extra static headers (rare). */
  headers?: Record<string, string>;
  noStream?: boolean;
  /** Serve streamed callers by replaying the completed call as one SSE chunk. */
  pseudoStream?: boolean;
  /** This upstream refuses the Worker's egress — run it from the tenant's connected
   *  runtime when one is online. See `VendorModule.requiresLocalEgress`. */
  requiresLocalEgress?: boolean;
  /** The provider serves an OpenAI-style `GET /models` for a tenant key, so a connected
   *  account can list the models it can actually call. See `VendorModule.listModels`. */
  listsModels?: boolean;
  /** The provider honours `prompt_cache_key`. Absent = the field is dropped. Opt in only
   *  with a one-line justification. See `VendorModule.acceptsPromptCacheKey`. */
  acceptsPromptCacheKey?: boolean;
}

const TIER_PREFIX = /^(FREE|STANDARD|PREMIUM|ULTRA):(.+)$/;

/** `<TIER>:<id>` → that tier; a bare id → STANDARD. */
export function parseModelShorthand(entry: string): { id: string; tier: AiModelTier } {
  const match = TIER_PREFIX.exec(entry);
  return match ? { id: match[2]!, tier: match[1] as AiModelTier } : { id: entry, tier: 'STANDARD' };
}

/** Expand one spec into its factory-built {@link VendorModule}. */
export function moduleFromSpec(spec: VendorSpec): VendorModule {
  return createOpenAICompatibleVendor({
    id: spec.id,
    baseUrl: spec.baseUrl,
    ...(spec.altBaseUrl ? { altBaseUrl: spec.altBaseUrl } : {}),
    ...(spec.altBaseUrls ? { altBaseUrls: spec.altBaseUrls } : {}),
    apiKeyEnv: spec.apiKeyEnv,
    catalog: spec.models.map((entry) => {
      const { id, tier } = parseModelShorthand(entry);
      const capabilities = spec.modelCapabilities?.[id];
      return { id, label: `${id} (${spec.brand})`, brand: spec.brand, tier, ...(capabilities ? { capabilities: [...capabilities] } : {}) };
    }),
    ...(spec.maxTokensField ? { maxTokensField: spec.maxTokensField } : {}),
    ...(spec.providerSampling ? { providerSampling: true } : {}),
    ...(spec.headers ? { headers: spec.headers } : {}),
    ...(spec.noStream ? { noStream: spec.noStream } : {}),
    ...(spec.pseudoStream ? { pseudoStream: spec.pseudoStream } : {}),
    ...(spec.requiresLocalEgress ? { requiresLocalEgress: spec.requiresLocalEgress } : {}),
    ...(spec.listsModels ? { listsModels: true } : {}),
    ...(spec.acceptsPromptCacheKey ? { acceptsPromptCacheKey: true } : {}),
    ...(spec.flagships
      ? {
          flagships: {
            agentic: `direct/${spec.id}/${spec.flagships.agentic}`,
            chat: `direct/${spec.id}/${spec.flagships.chat}`,
            ...(spec.flagships.gatedCoders
              ? { gatedCoders: spec.flagships.gatedCoders.map((id) => `direct/${spec.id}/${id}`) }
              : {}),
          },
        }
      : {}),
  });
}
