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
export interface VendorSpec extends Pick<Parameters<typeof createOpenAICompatibleVendor>[0],
  'id' | 'baseUrl' | 'apiKeyEnv' | 'altBaseUrl' | 'altBaseUrls' | 'maxTokensField' | 'providerSampling' |
  'headers' | 'noStream' | 'pseudoStream' | 'requiresLocalEgress' | 'listsModels' | 'acceptsPromptCacheKey'
> {
  brand: string;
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
}

const TIER_PREFIX = /^(FREE|STANDARD|PREMIUM|ULTRA):(.+)$/;

/** `<TIER>:<id>` → that tier; a bare id → STANDARD. */
export function parseModelShorthand(entry: string): { id: string; tier: AiModelTier } {
  const match = TIER_PREFIX.exec(entry);
  return match ? { id: match[2]!, tier: match[1] as AiModelTier } : { id: entry, tier: 'STANDARD' };
}

/** Expand one spec into its factory-built {@link VendorModule}. */
export function moduleFromSpec(spec: VendorSpec): VendorModule {
  const { models, brand, modelCapabilities, flagships, ...options } = spec;
  const directId = (id: string) => `direct/${options.id}/${id}`;
  return createOpenAICompatibleVendor({
    ...options,
    catalog: models.map((entry) => {
      const { id, tier } = parseModelShorthand(entry);
      const capabilities = modelCapabilities?.[id];
      return { id, label: `${id} (${brand})`, brand, tier, ...(capabilities ? { capabilities: [...capabilities] } : {}) };
    }),
    ...(flagships && {
      flagships: {
        agentic: directId(flagships.agentic),
        chat: directId(flagships.chat),
        ...(flagships.gatedCoders && { gatedCoders: flagships.gatedCoders.map(directId) }),
      },
    }),
  });
}
