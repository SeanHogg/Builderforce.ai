import { reportCaughtError, reportedFallback } from '../../observability/caughtErrorReporter';
/**
 * Vendor registry — single source of truth for which vendor owns which model,
 * how to classify a model's tier, and how to walk a multi-vendor cascade.
 *
 * Adding a new vendor: import its `VendorModule` and add it to `MODULES`. The
 * catalog/tier/cascade behavior is derived automatically from the module.
 */

import { amazonBedrockModule } from './amazonBedrock';
import { anthropicModule } from './anthropic';
import { azureOpenAiModule } from './azureOpenai';
import { cerebrasModule } from './cerebras';
import { cloudflareModule } from './cloudflare';
import { evermindModule } from './evermind';
import { googleAiModule } from './googleai';
import { nvidiaModule } from './nvidia';
import { ollamaModule } from './ollama';
import { ollamaLocalModule } from './ollamaLocal';
import { freetokenModule } from './freetoken';
import { openRouterModule } from './openrouter';
import { openAiCodexModule } from './openaiCodex';
import { xaiOAuthModule } from './xaiOAuth';
import { openAICompatibleModules, openAICompatibleModulesById } from './openaiCompatibleVendors';
import { registerSchemaDialectResolver } from '../jsonSchemaSanitize';
import { registerStrictShapeResolver } from '../messageShapeSanitizer';
import { reasoningIntentOpts, reasoningParamsForModel } from '../reasoningCapability';
import { declaredAttemptTimeoutMs, resolveAttemptTimeoutMs } from './attemptTimeout';
import { createCascadeAccounts, type AccountScopeParams } from './accountFailure';
import { ModelInputUnsupportedError, entryRefusesImages, requestCarriesImages } from './capabilityGate';
import {
  VendorRetryableError,
  VendorFatalError,
  VendorSchemaError,
  WorkerSubrequestExhaustedError,
  RequestAbortedError,
  isEmptyChatResponse,
  SCHEMA_TOO_COMPLEX_REASON,
  type AiModelTier,
  type VendorCallParams,
  type VendorCallResult,
  type VendorEgress,
  type VendorEnv,
  type VendorId,
  type VendorModelEntry,
  type VendorFlagships,
  type VendorModule,
  type VendorStreamResult,
  type UpstreamDiagnostic,
  type SchemaSupport,
} from './types';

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
const MODULES: ReadonlyArray<VendorModule> = [
  cerebrasModule, ollamaModule, nvidiaModule, cloudflareModule, openRouterModule, googleAiModule, anthropicModule, openAiCodexModule, xaiOAuthModule,
  // `azure-openai`/`amazon-bedrock`/`ollama-local` are autoRoute:false (one
  // operator- or tenant-configured deployment/credential, explicit
  // `direct/<vendor>/<id>` pin only) — position never affects auto-selected
  // FREE/PRO pool ordering.
  azureOpenAiModule, amazonBedrockModule, ollamaLocalModule, freetokenModule,
  // `evermind` is autoRoute:false (explicit `evermind/<ref>` pin only), so its
  // position never affects the auto-selected FREE/PRO pool ordering.
  evermindModule,
  ...openAICompatibleModules,
];

const MODULES_BY_ID: Record<VendorId, VendorModule> = {
  // Factory-built OpenAI-compatible commercial vendors first (spread, keyed by id);
  // the bespoke modules below are distinct ids, so nothing is overwritten.
  ...(openAICompatibleModulesById as Record<VendorId, VendorModule>),
  openrouter: openRouterModule,
  cerebras:   cerebrasModule,
  nvidia:     nvidiaModule,
  ollama:     ollamaModule,
  'ollama-local': ollamaLocalModule,
  freetoken:  freetokenModule,
  googleai:   googleAiModule,
  cloudflare: cloudflareModule,
  anthropic:  anthropicModule,
  'openai-codex': openAiCodexModule,
  'xai-oauth': xaiOAuthModule,
  evermind:   evermindModule,
  'azure-openai': azureOpenAiModule,
  'amazon-bedrock': amazonBedrockModule,
};

/** Wire the JSON-Schema sanitizer to read each vendor's `schemaDialect` from
 *  the registry (metadata-driven strip sets, no hardcoded vendor-id list).
 *  Done at module-init to avoid a circular import (the sanitizer is imported by
 *  the vendor modules themselves). Unknown ids resolve to no strip set. */
/** Same injection, same reason: the message-shape sanitizer is imported BY the
 *  vendor body builders, so it cannot import the registry back. A vendor whose
 *  constrained decoder is `limited` is a vendor whose request validator is strict —
 *  one piece of catalog metadata answers both questions. */
registerStrictShapeResolver((model: string): boolean => strictSchemaSupport(model) !== 'full');

registerSchemaDialectResolver((vendorId: string) => {
  const mod = (MODULES_BY_ID as Record<string, VendorModule | undefined>)[vendorId];
  return mod?.schemaDialect;
});

/** Used when a model id isn't in any vendor's catalog (treats as OpenRouter). */
const DEFAULT_VENDOR: VendorId = 'openrouter';

const INDEX: Map<string, { vendor: VendorId; entry: VendorModelEntry }> = new Map();
/** Per-vendor catalog lookup by the vendor's OWN (un-prefixed) id. Distinct from
 *  {@link INDEX}, which is keyed globally and lets two vendors that list the same id
 *  shadow each other — a per-candidate capability check must read the entry of the
 *  vendor it is actually about to call. */
const CATALOG_BY_VENDOR: Map<VendorId, Map<string, VendorModelEntry>> = new Map();
for (const mod of MODULES) {
  const own = new Map<string, VendorModelEntry>();
  for (const entry of mod.catalog) {
    INDEX.set(entry.id, { vendor: mod.id, entry });
    own.set(entry.id, entry);
  }
  CATALOG_BY_VENDOR.set(mod.id, own);
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

const VENDOR_PREFIXES: ReadonlyArray<{ prefix: string; vendor: VendorId }> = [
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
  for (const { prefix, vendor } of VENDOR_PREFIXES) {
    if (modelId.startsWith(prefix)) {
      return { vendor, modelId: modelId.slice(prefix.length) };
    }
  }
  return null;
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

// ---------------------------------------------------------------------------
// Dispatch — walk a model chain across vendors
// ---------------------------------------------------------------------------

type DispatchBody = Omit<VendorCallParams, 'apiKey' | 'model'>;

export interface DispatchAttempt {
  model: string;
  vendor: VendorId;
  status: number;
  error: string;
  /** Wall-clock time spent on this attempt, ms (diagnostic tracing). */
  durationMs?: number;
  /** Coarse failure class — rate_limit | timeout | auth | server_error |
   *  client_error | schema | network (diagnostic tracing). Derived from status +
   *  error, except `schema` which is set explicitly for a {@link VendorSchemaError}. */
  kind?: string;
  /** Stable machine-readable cause slug when one applies (e.g. `schema_too_complex`).
   *  Lets consumers branch on structured data instead of regex-sniffing the message. */
  reason?: string;
  /** The REAL upstream HTTP status before the gateway normalized it into its own
   *  class (e.g. a Gemini schema 400 normalized to the 422 request-error class is
   *  recorded here as `400`). Absent when `status` already IS the upstream status. */
  upstreamStatus?: number;
  /** Redacted upstream evidence (endpoint, correlation headers, edge-block flag).
   *  Absent when the attempt failed before a response existed. */
  diagnostic?: UpstreamDiagnostic;
}

/** The redacted diagnostic a thrown vendor error carries, when it carries one. */
function diagnosticOf(err: unknown): { diagnostic?: UpstreamDiagnostic } {
  const d = (err as { diagnostic?: UpstreamDiagnostic }).diagnostic;
  return d ? { diagnostic: d } : {};
}

/**
 * Coarse failure class for one attempt — populates `DispatchAttempt.kind` and,
 * rolled up, the trace's `classification`. Mirrors the buckets a consumer sees
 * in the failover breakdown. Derived from HTTP status, with an error-text
 * fallback for the status-0 (network / thrown-before-response) case so timeouts
 * stay distinguishable from generic network failures.
 */
export function kindForStatus(status: number, error?: string): string {
  if (status === 429) return 'rate_limit';
  if (status === 408) return 'timeout';
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500) return 'server_error';
  if (status >= 400) return 'client_error';
  if (error && /timed?\s*out|timeout|aborted/i.test(error)) return 'timeout';
  return 'network';
}

/**
 * Thrown when every candidate in the cascade fails. Carries the structured
 * `attempts[]` so the orchestrator can record per-vendor cooldowns *before*
 * surfacing the 429 to the caller — without this the dispatcher's failure
 * record is lost in `Error.message`.
 */
export class CascadeExhaustedError extends Error {
  constructor(
    kind: 'json' | 'stream',
    public readonly attempts: ReadonlyArray<DispatchAttempt>,
    public readonly skippedNoKey: ReadonlyArray<string>,
    public readonly skippedNoStream: ReadonlyArray<string> = [],
    /** Candidates skipped by the mid-cascade cooldown re-check. Named in the message
     *  because "0 attempts" with nothing else said reads as a bug in the composer. */
    public readonly skippedCooled: ReadonlyArray<string> = [],
    /** Candidates whose vendor declares `requiresLocalEgress` while this tenant has no
     *  runtime online. Named separately because the remedy is "connect a runtime", not
     *  "reconnect the account" — the credential was never even presented. */
    public readonly skippedNoEgress: ReadonlyArray<string> = [],
    /** Candidates the catalog declares text-only, skipped because the request carries
     *  image input (see `capabilityGate.ts`). */
    public readonly skippedNoVision: ReadonlyArray<string> = [],
    /** Candidates on a connected account that already failed at the account level earlier
     *  in this cascade (`accountFailure.ts`) — the earlier attempt carries the reason. */
    public readonly skippedAccountFailed: ReadonlyArray<string> = [],
  ) {
    const summary = attempts.map((a) => `${a.vendor}/${a.model}=${a.status}`).join(', ');
    const noKey = skippedNoKey.length    > 0 ? ` (skipped no-key: ${skippedNoKey.join(', ')})` : '';
    const noStr = skippedNoStream.length > 0 ? ` (skipped no-stream: ${skippedNoStream.join(', ')})` : '';
    const cooled = skippedCooled.length  > 0 ? ` (skipped cooled: ${skippedCooled.join(', ')})` : '';
    const noEgr = skippedNoEgress.length > 0 ? ` (skipped no-local-egress: ${skippedNoEgress.join(', ')})` : '';
    const noVis = skippedNoVision.length > 0 ? ` (skipped no-vision: ${skippedNoVision.join(', ')})` : '';
    const acct  = skippedAccountFailed.length > 0 ? ` (skipped account-failed: ${skippedAccountFailed.join(', ')})` : '';
    const head  = kind === 'stream' ? 'AI streaming vendor cascade exhausted' : 'AI vendor cascade exhausted';
    super(`${head} (${attempts.length} attempts: ${summary})${noKey}${noStr}${cooled}${noEgr}${noVis}${acct}`);
    this.name = 'CascadeExhaustedError';
  }
}

/** `AccountScopeParams`: which vendors are ONE connected account, and whose quota is
 *  shared — so an account-level failure skips its remaining models (`accountFailure.ts`). */
interface DispatchParams extends DispatchBody, AccountScopeParams {
  env: VendorEnv;
  modelChain: string[];
  /**
   * Defence-in-depth re-check: is this (vendor, model) cooled RIGHT NOW?
   *
   * The chain is filtered against cooldowns once, when it is composed. A cascade
   * then takes seconds — a slow vendor timeout is 15s on its own — during which a
   * concurrent request can cool a candidate this one is still about to try. Without
   * a re-check the cascade walks knowingly into it, spends the timeout, and cools it
   * a second time.
   *
   * Supplied by the CALLER (the proxy) rather than read here, because the cooldown
   * store imports this module and the reverse import would be a cycle. Absent = no
   * re-check, which is the pre-existing behaviour. Consulted only from the SECOND
   * candidate onward: the first has just been filtered, so a re-read there is pure
   * cost.
   */
  isCooled?: (vendor: VendorId, model: string) => Promise<boolean>;
  /**
   * Handed each attempt's upstream response headers, named by the candidate that drew
   * them — the account-quota read (`providerHeadroom.ts`). `dispatchInternal` turns it
   * into the per-attempt {@link VendorCallParams.observeHeaders}. Absent = unread.
   */
  onUpstreamHeaders?: (model: string, vendor: VendorId, headers: Headers) => void;
}

export interface DispatchResult extends VendorCallResult {
  modelUsed: string;
  vendorUsed: VendorId;
  attempts: DispatchAttempt[];
}

interface StreamDispatchResult extends VendorStreamResult {
  modelUsed: string;
  vendorUsed: VendorId;
  attempts: DispatchAttempt[];
}

/**
 * Resolve a model id to its vendor + the un-prefixed id the vendor expects.
 *   - `openrouter/<x>` → vendor=openrouter, vendorModel=`<x>`
 *   - `cerebras/<x>`   → vendor=cerebras,   vendorModel=`<x>`
 *   - `ollama/<x>`     → vendor=ollama,     vendorModel=`<x>`
 *   - bare ids         → catalog lookup, vendorModel = the bare id
 */
function resolveVendorAndModel(model: string): { vendorId: VendorId; vendorModel: string } {
  const prefix = parseVendorPrefix(model);
  if (prefix) return { vendorId: prefix.vendor, vendorModel: prefix.modelId };
  return { vendorId: vendorForModel(model), vendorModel: model };
}

/**
 * Per-surface configuration for {@link dispatchInternal}. The JSON and streaming
 * dispatchers differ ONLY in these four points — the chain walk, key/skip
 * handling, error classification, cooldown-relevant `attempts[]`, and
 * exhaustion error are identical and live once below.
 */
interface SurfaceConfig<R extends VendorCallResult | VendorStreamResult> {
  /** Tags the {@link CascadeExhaustedError} and toggles its no-stream list. */
  kind: 'json' | 'stream';
  /** Function name for the empty-chain guard message. */
  fnName: string;
  /** Log prefix (`''` for JSON, `'stream '` for streaming). */
  logTag: string;
  /** False → vendor doesn't support this surface; the model is skipped+recorded. */
  supports: (mod: VendorModule) => boolean;
  /** The vendor call for this surface (`mod.call` vs `mod.callStream`). */
  invoke: (mod: VendorModule, params: VendorCallParams) => Promise<R>;
  /** Post-success validation; may throw VendorRetryableError (empty-200 check). */
  validate?: (result: R, vendorId: VendorId, vendorModel: string) => void;
}

/**
 * Shared cascade walk for both the JSON and streaming surfaces. Resolves each
 * model to its vendor, skips no-key (and, per `supports`, no-surface) vendors,
 * invokes the call, and on `VendorRetryableError` advances to the next model —
 * recording every attempt so the proxy can apply per-vendor cooldowns before
 * surfacing exhaustion. Subrequest-exhaustion and request-abort short-circuit
 * the chain; any other error bubbles up (fatal).
 */
async function dispatchInternal<R extends VendorCallResult | VendorStreamResult>(
  params: DispatchParams,
  cfg: SurfaceConfig<R>,
): Promise<R & { modelUsed: string; vendorUsed: VendorId; attempts: DispatchAttempt[] }> {
  const { env, modelChain, reasoningIntent, isCooled, onUpstreamHeaders, isAccountScoped, sharesAccountQuota, ...rest } = params;
  if (modelChain.length === 0) {
    throw new Error(`${cfg.fnName}: modelChain is empty`);
  }

  const attempts: DispatchAttempt[] = [];
  const skippedNoKey: string[] = [];
  const skippedNoStream: string[] = [];

  const skippedCooled: string[] = [];
  const skippedNoEgress: string[] = [];
  const skippedNoVision: string[] = [];
  // Account-level failures seen in THIS cascade — see `AccountScopeParams`.
  const accounts = createCascadeAccounts(attempts, { isAccountScoped, sharesAccountQuota });
  // Loop-invariant: does this request carry image input? Decides the vision gate below.
  const needsVision = requestCarriesImages(rest.messages);

  // A tenant's own runtime is an egress of LAST resort, not a general route: only a
  // vendor whose upstream the Worker cannot reach — Kimi Code's edge 403, or the
  // private address a self-hosted Ollama/FreeToken engine lives at — declares
  // `requiresLocalEgress`, and only that vendor is handed the transport. Loop-invariant,
  // so it is resolved once rather than per candidate.
  const { egress, ...restNoEgress } = rest as typeof rest & { egress?: VendorEgress };

  for (const model of modelChain) {
    const { vendorId, vendorModel } = resolveVendorAndModel(model);
    const mod = MODULES_BY_ID[vendorId];
    if (accounts.skips(vendorId, model)) continue;
    if (!cfg.supports(mod)) {
      skippedNoStream.push(`${vendorId}:${model}`);
      continue;
    }
    // Image input onto a model the catalog declares text-only is a guaranteed 400
    // (`MiniMax-M1 not support img`). Skip it before it costs an attempt; an
    // uncatalogued model is unknown, not text-only, and is still tried.
    if (needsVision && entryRefusesImages(CATALOG_BY_VENDOR.get(vendorId)?.get(vendorModel))) {
      skippedNoVision.push(`${vendorId}:${model}`);
      continue;
    }
    // Re-check cooldown from the second candidate onward — see `isCooled`. A store
    // failure must never block a dispatch, so an error degrades to "not cooled".
    if (isCooled && attempts.length > 0 && await isCooled(vendorId, model).catch(reportedFallback(false, { source: 'application/llm/vendors/registry.ts', operation: 'isCooled', context: { vendorId, model } }))) {
      skippedCooled.push(`${vendorId}:${model}`);
      continue;
    }
    // No runtime online and this vendor cannot be reached from the Worker: skip it the
    // way a missing key is skipped, rather than spending a subrequest on a call whose
    // outcome is already known. Trying anyway is not "optimistic" — the direct path is
    // ALWAYS the Worker's own egress (this registry never runs on the tenant's machine),
    // so the answer never varies by tenant: Kimi's edge returns an HTML 403 before the
    // key is read, and a private Ollama/FreeToken address is unroutable by definition.
    // The cost of pretending otherwise was not just a wasted round-trip: 403 classifies
    // as `not_entitled`, so routine traffic painted a VALID connected account red and
    // mailed its owners "your integration stopped working" — advice they cannot act on,
    // when the real remedy is to connect a runtime.
    if (mod.requiresLocalEgress && !egress) {
      skippedNoEgress.push(`${vendorId}:${model}`);
      continue;
    }
    const apiKey = vendorId === 'openrouter'
      ? (env.OPENROUTER_MODEL_KEYS?.[vendorModel] ?? mod.apiKeyFrom(env))
      : mod.apiKeyFrom(env);
    if (!apiKey) {
      skippedNoKey.push(`${vendorId}:${model}`);
      continue;
    }

    // Derive the reasoning param for THIS candidate, not for the chain. The full
    // chain id (prefix intact) is what classifies: `claude-opus-4-8` is the direct
    // Anthropic vendor (native `thinking`), while `openrouter/anthropic/claude-…`
    // speaks the OpenAI shape and correctly resolves to nothing. A family with no
    // reasoning support yields `undefined` → this attempt's body is untouched, so
    // the conservative "drop when unknown" default survives on every failover hop.
    // An OpenRouter hop is named by its upstream slug so the catalog-driven
    // `reasoning: { effort }` check (cost PRD D4) can see it; every other hop keeps
    // classifying on the chain id alone.
    const reasoningParams = reasoningIntent
      ? reasoningParamsForModel(model, reasoningIntent.execParams, {
          ...reasoningIntentOpts(reasoningIntent),
          ...(vendorId === 'openrouter' ? { openRouterSlug: vendorModel } : {}),
        })
      : undefined;

    // Without this gate every candidate in every cascade would be tunnelled through
    // someone's laptop. The `!egress` half is already settled by the skip above.
    const egressForVendor = mod.requiresLocalEgress ? { egress } : {};

    // This candidate's deadline: the dispatch's budget, raised to the model's declared
    // floor (a frontier/large model must not inherit the free plan's 15s fast-fail).
    const attemptTimeoutMs = resolveAttemptTimeoutMs(rest.timeoutMs, declaredAttemptTimeoutMs(mod, vendorModel));

    const startedAt = Date.now();
    try {
      const result = await cfg.invoke(mod, {
        ...restNoEgress,
        ...egressForVendor,
        apiKey,
        model: vendorModel,
        ...(onUpstreamHeaders ? { observeHeaders: (headers: Headers) => onUpstreamHeaders(model, vendorId, headers) } : {}),
        ...(attemptTimeoutMs ? { timeoutMs: attemptTimeoutMs } : {}),
        ...(reasoningParams ? { extraBody: { ...rest.extraBody, ...reasoningParams } } : {}),
      });
      cfg.validate?.(result, vendorId, vendorModel);
      // `modelUsed` echoes what the caller asked for (with prefix preserved).
      return { ...result, modelUsed: model, vendorUsed: vendorId, attempts };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      // Worker hit Cloudflare's per-invocation subrequest cap — every future
      // fetch from this isolate is guaranteed to throw the same thing. Stop the
      // cascade and bubble up so the proxy surfaces a distinct 503 envelope
      // WITHOUT writing more cooldown KV entries (themselves more subrequests).
      if (err instanceof WorkerSubrequestExhaustedError) {
        attempts.push({ model, vendor: vendorId, status: 0, error: err.message, durationMs, kind: 'network' });
        throw err;
      }
      // Caller cancelled mid-run — stop the cascade (don't fail over and spend more).
      if (err instanceof RequestAbortedError) {
        attempts.push({ model, vendor: vendorId, status: 0, error: err.message, durationMs, kind: 'aborted' });
        throw err;
      }
      // Schema-too-complex: the upstream rejected the json_schema as too complex
      // for ITS constrained-decoding engine. A different vendor may accept the
      // same schema, so CASCADE — but normalize to the 422 request-error class
      // (so it writes NO cooldown; the model is healthy) and tag `kind: 'schema'`
      // + the real upstream status. If EVERY candidate rejects it, the proxy
      // surfaces a terminal `schema_too_complex` 4xx instead of a 429.
      if (err instanceof VendorSchemaError) {
        accounts.recordFailed({
          model, vendor: vendorId, status: 422, error: err.message, durationMs,
          kind: 'schema', reason: SCHEMA_TOO_COMPLEX_REASON, upstreamStatus: err.status,
          ...diagnosticOf(err),
        });
        reportCaughtError(err, { source: "application/llm/vendors/registry.ts", operation: "dispatchInternal", level: 'warning', context: { logMessage: `[vendors] ${cfg.logTag}${vendorId}/${model} rejected json_schema as too complex (upstream ${err.status}); trying next vendor (${attempts.length}/${modelChain.length})` } });
        continue;
      }
      if (err instanceof VendorRetryableError) {
        accounts.recordFailed({ model, vendor: vendorId, status: err.status, error: err.message, durationMs, kind: kindForStatus(err.status, err.message), ...diagnosticOf(err) });
        reportCaughtError(err, { source: "application/llm/vendors/registry.ts", operation: "dispatchInternal", level: 'warning', context: { logMessage: `[vendors] ${cfg.logTag}${vendorId}/${model} returned ${err.status}; trying next in chain (${attempts.length}/${modelChain.length} failed)` } });
        continue;
      }
      // Request-error (400/422) VendorFatalError: the payload is bad for THIS
      // vendor, but vendors differ on schema dialects — one may reject a tool/
      // json-schema another accepts. Advance the cascade instead of bubbling out
      // [1488]; if EVERY candidate request-errors, CascadeExhaustedError carries
      // these attempts and the proxy's exhaustedResponse surfaces a real 4xx (not
      // a misleading 429). recordFailure no-ops request_error, so no model cools.
      if (err instanceof VendorFatalError && (err.status === 400 || err.status === 422)) {
        accounts.recordFailed({ model, vendor: vendorId, status: err.status, error: err.message, durationMs, kind: kindForStatus(err.status, err.message), ...diagnosticOf(err) });
        reportCaughtError(err, { source: "application/llm/vendors/registry.ts", operation: "dispatchInternal", level: 'warning', context: { logMessage: `[vendors] ${cfg.logTag}${vendorId}/${model} returned ${err.status} (request error); trying next vendor (${attempts.length}/${modelChain.length})` } });
        continue;
      }
      throw err; // other VendorFatalError (or anything else) — bubble up
    }
  }

  // EVERY candidate was refused for the input it cannot read: that is a request the
  // caller must change (pin a vision model / drop the image), not an exhausted cascade —
  // a strict pin otherwise surfaced as a 429 that invites a doomed retry.
  if (attempts.length === 0 && skippedNoVision.length === modelChain.length) {
    const first = resolveVendorAndModel(modelChain[0]!);
    throw new ModelInputUnsupportedError(first.vendorId, [...new Set(modelChain)]);
  }
  throw new CascadeExhaustedError(cfg.kind, attempts, skippedNoKey, skippedNoStream, skippedCooled, skippedNoEgress, skippedNoVision, accounts.skipped);
}

/** Walk a model chain non-streaming. Throws if every model in the chain fails. */
export function dispatchVendor(params: DispatchParams): Promise<DispatchResult> {
  return dispatchInternal<VendorCallResult>(params, {
    kind: 'json',
    fnName: 'dispatchVendor',
    logTag: '',
    supports: () => true, // every vendor implements the non-streaming `call`
    invoke: (mod, p) => mod.call(p),
    // Empty-but-200 detection. Some free-tier upstreams accept a request, burn
    // 10–20s, then return `choices[0].message.content === ""` with no error
    // code. Treat as retryable so the cascade advances and the model gets cooled
    // via the `embedded` classification (5 min).
    validate: (result, vendorId, vendorModel) => {
      if (isEmptyChatResponse(result)) {
        throw new VendorRetryableError(
          vendorId,
          vendorModel,
          502,
          `embedded:empty: upstream returned 200 OK with no content for ${vendorId}/${vendorModel}`,
        );
      }
    },
  });
}

/**
 * Walk a model chain in streaming mode. Skips vendors that don't implement
 * `callStream` (e.g. Ollama). Throws if every streaming-capable model fails.
 */
export function dispatchVendorStream(params: DispatchParams): Promise<StreamDispatchResult> {
  return dispatchInternal<VendorStreamResult>(params, {
    kind: 'stream',
    fnName: 'dispatchVendorStream',
    logTag: 'stream ',
    supports: (mod) => !!mod.callStream,
    invoke: (mod, p) => mod.callStream!(p),
  });
}
