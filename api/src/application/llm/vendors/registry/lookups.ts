/**
 * Vendor registry lookups — prefix routing, tier/schema/tool capability reads,
 * catalog queries. Pure reads over {@link ./modules}.
 */

import { openAICompatibleModules } from '../openaiCompatibleVendors';
import type {
  AiModelTier,
  VendorEnv,
  VendorFlagships,
  VendorId,
  VendorModelEntry,
  VendorModule,
  SchemaSupport,
} from '../types';
import { DEFAULT_VENDOR, INDEX, MODULES, MODULES_BY_ID } from './modules';
import { parseVendorPrefixFrom } from '../../vendorPrefix';

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export const VENDOR_PREFIXES: ReadonlyArray<{ prefix: string; vendor: VendorId }> = [
  { prefix: 'openrouter/', vendor: 'openrouter' },
  { prefix: 'cerebras/',   vendor: 'cerebras' },
  { prefix: 'nim/',        vendor: 'nvidia' },
  { prefix: 'ollama/',     vendor: 'ollama' },
  { prefix: 'googleai/',   vendor: 'googleai' },
  // Our own model: `evermind/<r2-ref>` routes to the in-Worker EvermindLM. The
  // ref may itself contain `/` (it's an R2 key prefix) — parseVendorPrefix takes
  // everything after `evermind/` as the model id, which is exactly the ref.
  { prefix: 'evermind/',   vendor: 'evermind' },
  { prefix: 'openai-codex/', vendor: 'openai-codex' },
  { prefix: 'xai-oauth/', vendor: 'xai-oauth' },
  // Bespoke module (not part of `openAICompatibleModules`, so not covered by the
  // derived `direct/<vendor>/` mapping below) — added explicitly.
  { prefix: 'direct/azure-openai/', vendor: 'azure-openai' },
  { prefix: 'direct/amazon-bedrock/', vendor: 'amazon-bedrock' },
  { prefix: 'direct/ollama-local/', vendor: 'ollama-local' },
  { prefix: 'direct/freetoken/', vendor: 'freetoken' },
  { prefix: 'direct/bfi-serve/', vendor: 'bfi-serve' },
  // Cloudflare model ids natively start with `@cf/...` so they're
  // self-identifying without a `cloudflare/` URL-style prefix. We still accept
  // `cloudflare/@cf/...` for symmetry with the other vendors — callers who
  // prefer the explicit form can use it; bare `@cf/...` resolves via catalog.
  { prefix: 'cloudflare/', vendor: 'cloudflare' },
  // Explicit `direct/<vendor>/<model-id>` routing for every factory-built
  // OpenAI-compatible commercial vendor (`direct/openai/gpt-4o`,
  // `direct/groq/llama-3.3-70b-versatile`, `direct/deepseek/deepseek-chat`, …).
  //
  // The `direct/` namespace is REQUIRED to avoid a collision: a bare provider
  // prefix like `openai/` or `mistral/` would hijack OpenRouter's `<org>/<slug>`
  // model id namespace (`openai/gpt-oss-120b:free`, `mistralai/...`) and silently
  // re-route an OpenRouter model to the direct vendor. `direct/<vendor>/...` can
  // never collide with an OpenRouter slug. These vendors are autoRoute:false, so a
  // prefix pin is the ONLY way to reach them — exactly what the dataset wizard /
  // model picker passes through.
  //
  // Derived from the module list so the prefix set can never drift from the
  // registered vendors.
  ...openAICompatibleModules.map((m) => ({ prefix: `direct/${m.id}/`, vendor: m.id })),
];

/**
 * Parse an explicit vendor-prefixed model id.
 *
 * Caller may pass `openrouter/anthropic/claude-3-haiku`, `cerebras/llama3.1-8b`,
 * or `ollama/gpt-oss:120b` to route the request to a specific vendor without
 * relying on catalog membership. Returns `null` for bare ids — callers should
 * fall back to catalog lookup via `vendorForModel`.
 */
export function parseVendorPrefix(modelId: string): { vendor: VendorId; modelId: string } | null {
  return parseVendorPrefixFrom(modelId, VENDOR_PREFIXES);
}

export function vendorForModel(modelId: string): VendorId {
  const prefix = parseVendorPrefix(modelId);
  if (prefix) return prefix.vendor;
  return INDEX.get(modelId)?.vendor ?? DEFAULT_VENDOR;
}

/**
 * Whether the given vendor has an API key bound in this env. Centralised here
 * so neither the proxy nor the admin route has to repeat the per-vendor
 * `env.<NAME>_API_KEY` conditional — each vendor module owns its key-lookup.
 */
export function vendorKeyBound(env: VendorEnv, vendor: VendorId): boolean {
  return !!MODULES_BY_ID[vendor].apiKeyFrom(env);
}

/**
 * Whether this vendor can only be reached from the tenant's own connected runtime —
 * the ONE declaration ({@link VendorModule.requiresLocalEgress}), read here so a caller
 * that must PRE-FLIGHT the question (a strict pin, which has no second candidate to
 * fall through to) asks it in the same place `dispatchInternal` does.
 */
export function vendorRequiresLocalEgress(vendor: VendorId): boolean {
  return MODULES_BY_ID[vendor]?.requiresLocalEgress === true;
}

/**
 * Whether this vendor's model runs on the tenant's own hardware — the ONE declaration
 * ({@link VendorModule.runsOnDevice}). Not {@link vendorRequiresLocalEgress}: a cloud
 * upstream that merely refuses the Worker's egress (Kimi) is priced, not "local".
 */
export function vendorRunsOnDevice(vendor: VendorId): boolean {
  return MODULES_BY_ID[vendor]?.runsOnDevice === true;
}

/**
 * The output ceiling a call to `vendor` actually went upstream with: the request's `max_tokens`, or none when the
 * vendor omits it ({@link VendorModule.omitsMaxOutputTokens}) — a turn past a ceiling never sent is not "cut off".
 */
export const vendorOutputCeiling = (vendor: VendorId, maxTokens?: number): number | undefined => (MODULES_BY_ID[vendor]?.omitsMaxOutputTokens || !maxTokens || maxTokens <= 0 ? undefined : maxTokens);

export function tierForModel(modelId: string): AiModelTier {
  const prefixed = parseVendorPrefix(modelId);
  const mod = MODULES_BY_ID[prefixed?.vendor ?? vendorForModel(modelId)];
  // A routing prefix (`direct/qwen/…`) is not part of the vendor's catalog id — the
  // catalog lists `qwen3.8-max` — so the prefixed id always missed and fell to the
  // vendor's default tier, which flattened every connected account's models into one
  // tier and left role ordering nothing to order by. Ask about the bare id, unless the
  // vendor catalogs the prefixed form itself.
  const id = prefixed && !mod.catalog.some((e) => e.id === modelId) ? prefixed.modelId : modelId;
  return mod.tierFor(id);
}

/**
 * Can this model id do FUNCTION/TOOL CALLING at all? Reads the ONE declaration
 * ({@link VendorModule.supportsTools}) off the vendor the id routes to, so every
 * caller that is about to pin a model onto a TOOL-DRIVEN run asks the same
 * question in the same place.
 *
 * Why this exists: a tool-less backend handed `tools` does not error — it answers
 * in prose — so an agent loop pinned to it narrates the calls it can never emit
 * and silently does no work (observed with a project-Evermind hard pin on a cloud
 * agent run). Callers use this to REFUSE the pin up front; the vendor additionally
 * hard-rejects a tool-bearing request as a backstop.
 *
 * Defaults to `true` for every vendor that does not opt out, so adding a vendor
 * never silently marks it tool-less.
 */
export function modelSupportsTools(modelId: string): boolean {
  return MODULES_BY_ID[vendorForModel(modelId)].supportsTools !== false;
}

/**
 * A family-level fallback for models we do NOT catalog.
 *
 * The premium OpenRouter long tail is off our catalog by definition — hundreds of
 * ids, of which the Gemini family shares the decoder whose complexity ceiling
 * produces `schema_too_complex`. Matching on the family name catches both
 * `googleai/gemini-*` (direct) and `google/gemini-*` (OpenRouter-routed), which the
 * catalog cannot because one of them isn't in it.
 *
 * Deliberately LAST: an explicit catalog entry always wins. This exists so an
 * uncatalogued id degrades to a known ceiling rather than to a wrong assumption of
 * 'full', which is what turns into a 400 the caller cannot have anticipated.
 */
function familySchemaSupport(modelId: string): SchemaSupport | null {
  return /gemini/i.test(modelId) ? 'limited' : null;
}

/**
 * How much of a strict `json_schema` this model's decoder will accept.
 * Resolution order: catalog entry → vendor default → family fallback → 'full'.
 */
export function strictSchemaSupport(modelId: string): SchemaSupport {
  const entry = catalogEntry(modelId);
  if (entry?.strictSchema) return entry.strictSchema;
  const vendorDefault = entry ? MODULES_BY_ID[entry.vendor]?.schemaDialect?.strictSchema : undefined;
  if (vendorDefault) return vendorDefault;
  return familySchemaSupport(modelId) ?? 'full';
}

export function catalogEntry(modelId: string): (VendorModelEntry & { vendor: VendorId }) | null {
  const hit = INDEX.get(modelId);
  if (!hit) return null;
  return { ...hit.entry, vendor: hit.vendor };
}

/**
 * Does this model id actually ROUTE somewhere — an explicit vendor prefix, or a
 * catalog entry?
 *
 * {@link vendorForModel} can never answer this: it falls back to
 * `DEFAULT_VENDOR` for anything unrecognised, so a typo'd id looks routable and
 * is dispatched to a vendor that has never heard of it. That failure is silent
 * and permanent — a project pinned its Evermind teacher to `xai/grok-4.5` (the
 * routable forms are `direct/xai/…` and `xai-oauth/…`), which fell through to
 * the default vendor and returned HTTP 503 on every coordinator alarm: ~1,977
 * identical faults over four days, none of them self-correcting.
 *
 * Call this wherever a model id is ACCEPTED FROM A USER — pins, teacher
 * selection, agent configuration — so an unroutable id is refused at the write
 * instead of failing forever at dispatch.
 */
export function isRoutableModel(modelId: string): boolean {
  const id = modelId.trim();
  if (!id) return false;
  return parseVendorPrefix(id) !== null || INDEX.has(id);
}

export function getCatalog(): ReadonlyArray<VendorModelEntry & { vendor: VendorId }> {
  return MODULES.flatMap((mod) =>
    mod.catalog.map((entry) => ({ ...entry, vendor: mod.id })),
  );
}

export function getModule(id: VendorId): VendorModule {
  return MODULES_BY_ID[id];
}

/** All registered vendor ids, in registry order (cerebras → ollama → nvidia → openrouter). */
export function getAllVendorIds(): VendorId[] {
  return MODULES.map((m) => m.id);
}

/**
 * Every model of the given tiers, EXCLUDING vendors that opt out of auto-routing
 * (`autoRoute: false`). This is the composer for the gateway's auto-selected
 * FREE/PRO pools: a non-auto-route vendor (Ollama) stays in the catalog — and so
 * remains reachable via an explicit `ollama/<id>` pin — but can never be the model
 * a cascade silently falls onto. Reading the module's `autoRoute` flag here leaves
 * the "all models of a tier" query (catalog/admin) honest.
 */
export function autoRoutableModelsByTier(...tiers: AiModelTier[]): string[] {
  const set = new Set(tiers);
  return MODULES.filter((mod) => mod.autoRoute !== false).flatMap((mod) =>
    mod.catalog.filter((m) => set.has(m.tier) && m.autoRoute !== false).map((m) => m.id),
  );
}

/**
 * Superseded id → successor id, folded from every catalog entry's `supersedes`. This is
 * the ONE source of model-version bumps: the vendor file that declares a model also
 * declares what it replaces, so no routing list ever has to be edited for a release.
 */
export function catalogSupersessions(): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const mod of MODULES) {
    // A pin may carry the vendor's route prefix (`direct/amazon-bedrock/<id>`,
    // `openrouter/<id>`), so every prefixed spelling of an old id is rewritten too —
    // keeping the prefix, so the successor still routes to the same vendor.
    const prefixes = VENDOR_PREFIXES.filter((p) => p.vendor === mod.id).map((p) => p.prefix);
    for (const entry of mod.catalog) {
      for (const old of entry.supersedes ?? []) {
        out[old] = entry.id;
        for (const prefix of prefixes) out[`${prefix}${old}`] = `${prefix}${entry.id}`;
      }
    }
  }
  return out;
}

/** The vendor's declared flagship for the turn shape, or null when it declares none. */
export function vendorFlagship(vendor: string, agentic: boolean): string | null {
  const mod = (MODULES_BY_ID as Record<string, VendorModule | undefined>)[vendor];
  const flagships = mod?.flagships;
  return flagships ? (agentic ? flagships.agentic : flagships.chat) : null;
}

/** A vendor's plan-gated coders (routed ids) — see `VendorFlagships.gatedCoders`. */
export function vendorGatedCoders(vendor: string): readonly string[] {
  return (MODULES_BY_ID as Record<string, VendorModule | undefined>)[vendor]?.flagships?.gatedCoders ?? [];
}

/** Every vendor that declares flagships → its flagships, in registry order. */
export function allVendorFlagships(): ReadonlyArray<{ vendor: VendorId } & VendorFlagships> {
  return MODULES.flatMap((mod) => (mod.flagships ? [{ vendor: mod.id, ...mod.flagships }] : []));
}
