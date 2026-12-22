/**
 * Shared factory for OpenAI-compatible vendor modules.
 *
 * The overwhelming majority of commercial LLM providers expose a standard
 * OpenAI `/chat/completions` endpoint (POST, `Authorization: Bearer <key>`,
 * `{ model, messages, ... }` body, OpenAI response shape). Rather than hand-roll
 * a near-duplicate ~75-line module per provider, every such vendor is built from
 * this one factory — it returns a fully-wired {@link VendorModule} that plugs
 * into the SAME registry-driven dispatch / cooldown / fallback machinery as the
 * bespoke modules (anthropic / cloudflare / googleai keep their own wire format).
 *
 * Each factory-built vendor:
 *   - reads its key from a typed `VendorEnv` field (`apiKeyEnv`),
 *   - routes through `executeChatCompletion` / `executeChatCompletionStream`,
 *   - is reachable via an explicit `<vendor>/<model-id>` pin (registry prefix),
 *   - defaults to `autoRoute: false` so it never silently enters the auto-selected
 *     FREE/PRO pools (the curated free/paid pools stay exactly as tuned) — a
 *     caller opts in per-call by pinning the vendor-prefixed id.
 */

import { fnv1a32 } from '@builderforce/code/hash';
import { pseudoStreamFromCall } from './pseudoStream';
import { sanitizeExtraBodyForVendor } from '../jsonSchemaSanitize';
import { createIsolateMemo } from '../../../infrastructure/cache/isolateMemo';
import {
  AUTH_STATUSES,
  buildOpenAIChatBody,
  executeChatCompletion,
  executeChatCompletionStream,
  forwardCallOpts,
  VendorFatalError,
  VendorRetryableError,
  type AiModelTier,
  type VendorCallParams,
  type VendorCallResult,
  type VendorEnv,
  type VendorFlagships,
  type VendorId,
  type VendorModelEntry,
  type VendorModule,
  type VendorStreamResult,
} from './types';
import { readJsonResponse } from '../../shared/readJsonResponse';

/** The subset of {@link VendorEnv} keys that are simple `string | null` API-key
 *  fields — the only thing the OpenAI-compatible factory needs to read. Every
 *  member of `VendorEnv` is a `string | null` key, so this is just its keyset
 *  (kept as a named alias for intent at call sites). */
export type VendorApiKeyEnv = {
  [K in keyof VendorEnv]-?: Exclude<VendorEnv[K], null | undefined> extends string ? K : never
}[keyof VendorEnv] & string;

interface OpenAICompatibleVendorOptions {
  /** Registry id (must be a member of {@link VendorId}). */
  id: VendorId;
  /** Full chat-completions URL, e.g. `https://api.groq.com/openai/v1/chat/completions`. */
  baseUrl: string;
  /** A SIBLING REGIONAL HOST for the same vendor, when the provider runs two
   *  independent platforms whose keys are not interchangeable (Moonshot's
   *  international `api.moonshot.ai` vs China `api.moonshot.cn`). Nothing about a
   *  key says which platform issued it, so a single hard-coded host silently 401s
   *  half the world's credentials. When set, an auth rejection from `baseUrl` is
   *  retried ONCE here, and the winning host is remembered for that key — see
   *  {@link resolveRegionalEndpoint}. Leave unset for single-host vendors. */
  altBaseUrl?: string;
  /** An ORDERED list of sibling hosts, for a vendor spread across more than two
   *  platforms (Qwen: pay-as-you-go dashscope, the Token Plan host, and the Coding
   *  Plan host, whose keys are none of them interchangeable). On an auth rejection
   *  from `baseUrl`, these are tried in order until one accepts the credential, and
   *  the winning host is remembered for that key. Mutually exclusive with
   *  {@link OpenAICompatibleVendorOptions.altBaseUrl}; a caller passes one or the other. */
  altBaseUrls?: string[];
  /** Typed `VendorEnv` field holding the Bearer key. */
  apiKeyEnv: VendorApiKeyEnv;
  /** Curated catalog. Most factory vendors carry a small static default set of
   *  real, current model ids — enough that an explicit `<vendor>/<id>` pin, the
   *  admin health probe, and tier classification all work. Callers may also pin
   *  any model id the provider hosts (not just catalog members) via the prefix. */
  catalog?: ReadonlyArray<VendorModelEntry>;
  /** Default tier for non-catalog model ids on this vendor. Default `STANDARD`. */
  defaultTier?: AiModelTier;
  /** Extra static headers (rare — e.g. an HTTP-Referer attribution header). */
  headers?: Record<string, string>;
  /** Output-token field name when the provider deviates from `max_tokens`. */
  maxTokensField?: 'max_tokens' | 'max_completion_tokens';
  /** The provider chooses sampling per model — see `OpenAIChatBodyOptions.providerSampling`. */
  providerSampling?: boolean;
  /** The provider honours `prompt_cache_key` — see `VendorModule.acceptsPromptCacheKey`.
   *  Default `false`: the field is dropped, so a strict endpoint never 400s on it. */
  acceptsPromptCacheKey?: boolean;
  /** Transform the passthrough `extraBody` — e.g. strip draft-07 JSON-Schema
   *  keywords a strict vendor validator (Cerebras) rejects. */
  transformExtra?: (extraBody: Record<string, unknown> | undefined) => Record<string, unknown> | undefined;
  /** Whether this vendor may be auto-selected into FREE/PRO pools. Default `false`
   *  — factory vendors are explicit-pin-only so they don't disturb the tuned
   *  curated pools. Pass `true` only for a vendor intended for the auto rotation. */
  autoRoute?: boolean;
  /** Omit the streaming surface (a vendor without SSE support). Default: streaming on.
   *  NOTE: a `noStream` vendor is SKIPPED entirely on a streaming dispatch — use
   *  {@link OpenAICompatibleVendorOptions.pseudoStream} instead when the vendor should
   *  still serve streamed requests, just not incrementally. */
  noStream?: boolean;
  /**
   * Serve streaming requests by replaying the completed non-streaming call as a
   * one-shot SSE, via the shared {@link pseudoStreamFromCall} adapter.
   *
   * For a vendor whose transport genuinely cannot stream — Kimi Code runs over the
   * request/response host relay, so an SSE body would arrive whole regardless. The
   * alternative, `noStream`, would make streaming dispatch SKIP the vendor: a caller
   * that streams would silently never reach the account they connected.
   */
  pseudoStream?: boolean;
  /** Per-vendor JSON-Schema dialect (see `VendorModule.schemaDialect`). Declaring it is
   *  enough: unless `transformExtra` is given explicitly, the factory applies it to every
   *  request's `response_format` via `sanitizeExtraBodyForVendor`. */
  schemaDialect?: VendorModule['schemaDialect'];
  /** Per-attempt deadline declaration (see `VendorModule.attemptTimeoutMs`). */
  attemptTimeoutMs?: VendorModule['attemptTimeoutMs'];
  /** This upstream refuses the Worker's own egress — see `VendorModule.requiresLocalEgress`. */
  requiresLocalEgress?: boolean;
  /** The vendor's flagships as ROUTED ids — see `VendorModule.flagships`. */
  flagships?: VendorFlagships;
  /** The provider serves an OpenAI-style `GET /models` beside its chat endpoint, so the
   *  module can list what a tenant key can call — see `VendorModule.listModels`. */
  listsModels?: boolean;
}

/**
 * Which regional host a given credential belongs to, remembered per key.
 *
 * This is deliberately NOT the read-through cache (`getOrSetCached`): that helper
 * caches DATA, which changes and therefore needs cross-isolate invalidation, and it
 * needs a KV binding the vendor layer does not have — `VendorEnv` is a flat bag of
 * secrets by design. What is memoized here is an IMMUTABLE fact about a credential
 * (the platform that issued it never changes for a given key), so a stale entry is
 * impossible and a cold isolate costs exactly one extra 401. Without it, every call
 * on a China-platform key would pay a wasted rejection against the international
 * host first.
 *
 * Keys are stored as a non-reversible 32-bit digest, never the secret itself — this
 * map outlives the request in module scope, and an isolate is shared across tenants.
 * Bounded so a long-lived isolate seeing many tenants cannot grow it without limit.
 */
/**
 * Which of the vendor's hosts a key lives on — an INDEX into that vendor's endpoint
 * list, never a URL. One key is resolved against several endpoints on the same host
 * set (chat, stream, `/models`); remembering the URL of whichever call ran first would
 * send the next call to the right host but the WRONG path.
 */
const REGION_MEMO_MAX_ENTRIES = 512;
const regionByKeyDigest = createIsolateMemo<number>({ maxEntries: REGION_MEMO_MAX_ENTRIES });

/** FNV-1a over the key + vendor id. Not cryptographic and does not need to be: a
 *  collision only picks the wrong host FIRST, which the fallback then corrects. */
function keyDigest(vendorId: string, apiKey: string): string {
  return fnv1a32(`${vendorId}:${apiKey}`).toString(36);
}

function rememberRegion(digest: string, hostIndex: number): void {
  regionByKeyDigest.set(digest, hostIndex); // bounded: the memo evicts its oldest entry past the cap
}

/** True for the rejections that mean "wrong platform for this key" — the upstream
 *  refused the CREDENTIAL, which is exactly the case a sibling host can answer.
 *  A capacity 403 never reaches here: it is normalized to 429 upstream. */
function isAuthRejection(error: unknown): boolean {
  return error instanceof VendorRetryableError && AUTH_STATUSES.has(error.status);
}

/**
 * Run `attempt` against the host this key is known to live on, falling back to the
 * sibling host(s) when the credential is REJECTED (never on a transient failure —
 * re-sending a 429 or a 502 to a different platform would just spend the caller's
 * money to learn nothing).
 *
 * When every host rejects, the PRIMARY error is what propagates: the operator asked
 * for the default platform, and an error naming a sibling would send them to fix an
 * account they never meant to use.
 */
async function resolveRegionalEndpoint<T>(
  vendorId: string,
  apiKey: string,
  primary: string,
  alternates: string[],
  attempt: (endpoint: string) => Promise<T>,
): Promise<T> {
  if (alternates.length === 0) return attempt(primary);

  const digest = keyDigest(vendorId, apiKey);
  const endpoints = [primary, ...alternates];
  // The memo remembers an index into the endpoint list, never a URL — see RegionSide.
  const firstIndex = regionByKeyDigest.get(digest) ?? 0;
  const firstEndpoint = endpoints[firstIndex] ?? primary;

  let firstError: unknown;
  // True when the attempt that just failed hit `primary` — its error is the one worth
  // reporting when every platform refuses the key.
  const firstEndpointWasPrimary = firstIndex === 0;

  try {
    const result = await attempt(firstEndpoint);
    rememberRegion(digest, firstIndex);
    return result;
  } catch (error) {
    if (!isAuthRejection(error)) throw error;
    firstError = error;
  }

  // Walk the remaining hosts in declaration order until one accepts the credential.
  let lastError: unknown = firstError;
  for (let i = 0; i < endpoints.length; i += 1) {
    if (i === firstIndex) continue;
    try {
      const result = await attempt(endpoints[i]!);
      rememberRegion(digest, i);
      return result;
    } catch (error) {
      if (!isAuthRejection(error)) throw error;
      lastError = error;
    }
  }

  // Every platform refused it. Forget the memo so a key that is later fixed on any
  // side is not pinned to whichever host happened to be tried first.
  regionByKeyDigest.delete(digest);
  // Whichever attempt hit `primary` is the one worth reporting.
  throw firstEndpointWasPrimary ? firstError : lastError;
}

/**
 * Build a fully-wired OpenAI-compatible {@link VendorModule}. The returned module
 * is registered in `vendors/registry.ts` exactly like a hand-rolled one.
 */
export function createOpenAICompatibleVendor(opts: OpenAICompatibleVendorOptions): VendorModule {
  const {
    id, baseUrl, altBaseUrls, altBaseUrl, apiKeyEnv, headers,
    catalog = [],
    defaultTier = 'STANDARD',
    maxTokensField,
    providerSampling = false,
    autoRoute = false,
    noStream = false,
    pseudoStream = false,
    schemaDialect,
    requiresLocalEgress = false,
    flagships,
    attemptTimeoutMs,
    acceptsPromptCacheKey = false,
  } = opts;
  // A declared dialect applies itself — a vendor never has to remember to wire the
  // sanitizer as well as declare what it rejects. An explicit `transformExtra` wins.
  const transformExtra = opts.transformExtra
    ?? (schemaDialect ? (extra: Record<string, unknown> | undefined) => sanitizeExtraBodyForVendor(id, extra) : undefined);

  const catalogById = new Map(catalog.map((m) => [m.id, m]));
  // The ordered sibling hosts this key can fall back to across platforms. Most vendors
  // have none (single host); a two-platform vendor passes `altBaseUrl`; Qwen passes an
  // ordered `altBaseUrls` list across its three platforms.
  const alternates: string[] = altBaseUrls ?? (altBaseUrl ? [altBaseUrl] : []);
  const bodyOpts = (maxTokensField || transformExtra || providerSampling || acceptsPromptCacheKey)
    ? {
        ...(maxTokensField ? { maxTokensField } : {}),
        ...(transformExtra ? { transformExtra } : {}),
        ...(providerSampling ? { providerSampling } : {}),
        ...(acceptsPromptCacheKey ? { acceptsPromptCacheKey } : {}),
      }
    : undefined;
  const buildBody = (params: VendorCallParams): Record<string, unknown> =>
    buildOpenAIChatBody(params, bodyOpts);

  const mod: VendorModule = {
    id,
    catalog,
    autoRoute,
    ...(schemaDialect ? { schemaDialect } : {}),
    ...(attemptTimeoutMs ? { attemptTimeoutMs } : {}),
    ...(requiresLocalEgress ? { requiresLocalEgress } : {}),
    ...(acceptsPromptCacheKey ? { acceptsPromptCacheKey } : {}),
    ...(flagships ? { flagships } : {}),
    tierFor(modelId: string): AiModelTier {
      return catalogById.get(modelId)?.tier ?? defaultTier;
    },
    apiKeyFrom(env: VendorEnv): string | null {
      return (env[apiKeyEnv] as string | null | undefined) ?? null;
    },
    async call(params: VendorCallParams): Promise<VendorCallResult> {
      return resolveRegionalEndpoint(id, params.apiKey, baseUrl, alternates, (endpoint) =>
        executeChatCompletion({
          vendorId: id,
          endpoint,
          apiKey: params.apiKey,
          model: params.model,
          body: { ...buildBody(params), stream: false },
          ...(headers ? { headers } : {}),
          ...forwardCallOpts(params),
        }));
    },
  };

  if (pseudoStream) {
    // Still a streaming-capable vendor as far as the cascade is concerned — it just
    // delivers the whole answer in one chunk. Rides the SAME adapter as the Responses
    // vendors, so usage and resolved model survive into the stream.
    mod.callStream = async (params: VendorCallParams): Promise<VendorStreamResult> =>
      pseudoStreamFromCall(await mod.call(params), params);
  } else if (!noStream) {
    mod.callStream = async (params: VendorCallParams): Promise<VendorStreamResult> =>
      resolveRegionalEndpoint(id, params.apiKey, baseUrl, alternates, (endpoint) =>
        executeChatCompletionStream({
          vendorId: id,
          endpoint,
          apiKey: params.apiKey,
          model: params.model,
          body: buildBody(params),
          ...(headers ? { headers } : {}),
          ...forwardCallOpts(params),
        }));
  }

  if (opts.listsModels) {
    // Same host pair and same per-key platform memo as the chat calls: a Token Plan key
    // that chat already learned lives on the alt host lists its models from there too.
    const modelsUrl = modelsEndpoint(baseUrl);
    // The sibling /models hosts mirror the chat fallback order: a key that chat already
    // learned lives on a sibling platform lists its models from that same host.
    const altModelsUrls = alternates.map((host) => modelsEndpoint(host));
    mod.listModels = (apiKey: string): Promise<string[]> =>
      resolveRegionalEndpoint(id, apiKey, modelsUrl, altModelsUrls, (endpoint) =>
        fetchModelIds(id, endpoint, apiKey, headers));
  }

  return mod;
}

/** A chat-completions URL's sibling listing URL (`…/v1/chat/completions` → `…/v1/models`). */
function modelsEndpoint(chatUrl: string): string {
  return chatUrl.replace(/\/chat\/completions$/, '/models');
}

const MODEL_LIST_TIMEOUT_MS = 10_000;

/**
 * `GET /models` on one host → the ids in its OpenAI-shaped `{ data: [{ id }] }` body.
 * A credential rejection is thrown as the RETRYABLE auth class so
 * {@link resolveRegionalEndpoint} tries the sibling platform, exactly as a chat call would.
 */
async function fetchModelIds(
  vendorId: VendorId,
  endpoint: string,
  apiKey: string,
  headers: Record<string, string> | undefined,
): Promise<string[]> {
  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${apiKey}`, ...(headers ?? {}) },
    signal: AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS),
  });
  if (AUTH_STATUSES.has(res.status)) {
    throw new VendorRetryableError(vendorId, 'models', res.status, 'model listing rejected the credential');
  }
  if (!res.ok) throw new VendorFatalError(vendorId, res.status, 'model listing failed');
  const body = await readJsonResponse<{ data?: Array<{ id?: unknown }> }>(res);
  return (body?.data ?? [])
    .map((entry) => entry?.id)
    .filter((modelId): modelId is string => typeof modelId === 'string' && modelId.length > 0);
}
