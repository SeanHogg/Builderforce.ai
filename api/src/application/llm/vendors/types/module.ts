/**
 * The vendor MODULE contract — the canonical extension point. Each provider ships exactly one
 * `VendorModule` and the registry derives everything else (catalog, tier classification,
 * cross-vendor cascade) from it.
 */

import type { ModelTier } from '@builderforce/model-catalog';
import type { VendorEnv } from './vendorEnv';
import type { VendorCallParams, VendorCallResult, VendorStreamResult } from './call';

export type VendorId =
  // ── Bespoke wire-format vendors (hand-rolled modules)
  | 'openrouter' | 'cerebras' | 'ollama' | 'ollama-local' | 'nvidia' | 'googleai' | 'cloudflare' | 'anthropic' | 'openai-codex' | 'xai-oauth'
  // ── A tenant's OWN FreeToken engine. OpenAI-wire (so it reuses the shared body +
  //    SSE helpers) but self-hosted like `ollama-local`, so its base URL and model
  //    arrive in the same `<apiKey>::<baseUrl>::<model>` sentinel — which is why it is
  //    a small bespoke module rather than a `createOpenAICompatibleVendor` call (that
  //    factory bakes in ONE fixed vendor host).
  | 'freetoken'
  // ── Synapse's `bfi serve`, a tenant's OWN engine on the same OpenAI-wire shape as
  //    `freetoken` (`selfHostedOpenAI.ts`).
  | 'bfi-serve'
  // ── ONE operator-configured Azure resource/deployment (OpenAI-wire-compatible
  //    body, but a per-resource URL + `api-key` header — see azureOpenai.ts).
  | 'azure-openai'
  // ── ONE operator-configured AWS credential/region — AWS SigV4 auth, Converse
  //    API wire format (not OpenAI-compatible) — see amazonBedrock.ts.
  | 'amazon-bedrock'
  // ── Our OWN model: serves a published `.evermind` artifact from R2 via the
  //    builderforce-memory runtime (on-CPU, in-Worker). Reached only via an
  //    explicit `evermind/<ref>` pin (autoRoute:false). See vendors/evermind.ts.
  | 'evermind'
  // ── OpenAI-compatible commercial vendors (createOpenAICompatibleVendor factory).
  //    Each exposes a standard `/chat/completions` endpoint + Bearer auth, so they
  //    ride the shared transport. Reachable via an explicit `<vendor>/<id>` pin
  //    (autoRoute:false — they don't pollute the auto-selected FREE/PRO pools) and
  //    participate in the same dispatch/cooldown/fallback machinery as the rest.
  | 'openai' | 'groq' | 'deepseek' | 'mistral' | 'together' | 'fireworks' | 'qwen'
  | 'deepinfra' | 'xai' | 'perplexity' | 'moonshot' | 'kimi-code' | 'hyperbolic' | 'novita'
  | 'sambanova' | 'lepton' | 'anyscale' | 'octoai' | 'featherless' | 'inferencenet'
  | 'targon' | 'avian' | 'nebius' | 'baseten' | 'lambda' | 'klusterai'
  | 'parasail' | 'nscale' | 'chutes' | 'ai21' | 'siliconflow' | 'minimax' | 'cohere'
  // ── BYO-only vendor: no operator pool key; only reachable when a tenant
  //    connects their own Meta AI account from the provider-keys settings page.
  | 'meta'
  // ── NOT a dispatchable vendor: labels a result the platform answered WITHOUT a
  //    model (the deterministic step, cost lever D7). No module is registered for it,
  //    so nothing can route to it — it exists so a ProxyResult can name who served it.
  | 'builderforce';

/**
 * Tier classification per model — drives pricing, plan gating, and the
 * Free vs Pro model pool composition.
 *   FREE     — wrapped by the Free plan (free upstream models)
 *   STANDARD — paid, low-cost
 *   PREMIUM  — paid, mid-cost (e.g. Claude Sonnet, GPT-4o)
 *   ULTRA    — paid, high-cost (e.g. Claude Opus, GPT-o3)
 *
 * The ladder itself is `@builderforce/model-catalog`'s `ModelTier`, shared with every
 * routing host; this name is the api's spelling of it.
 */
export type AiModelTier = ModelTier;

/** Shape-routing capabilities a model supports. Drives `reorderPoolByShape`
 *  per-catalog-entry so non-OpenRouter models can be promoted for tool/vision/
 *  structured/ocr requests instead of relying on OpenRouter-centric id sets [1429]. */
export type AiCapability = 'tools' | 'structured_output' | 'vision' | 'ocr';

/**
 * How much of a STRICT `response_format: json_schema` a model's constrained-decoding
 * engine will actually accept.
 *
 *   'full'    — arbitrary nesting; the request goes through as written.
 *   'limited' — accepts strict schemas but rejects complex ones with a 400
 *               (`schema_too_complex`). Gemini's decoder is the known case: it 400s on
 *               schemas OpenAI and Anthropic accept without comment.
 *   'none'    — no constrained decoding; a strict schema must be downgraded to loose
 *               `json_object` before dispatch or it 400s outright.
 *
 * This is CATALOG METADATA, not a heuristic. `isLowSchemaCeilingModel` used to be a
 * bare `/gemini/i` regex with its own comment saying the authoritative ceilings
 * belonged here — which meant every new vendor with a weak decoder was invisible to
 * routing until someone hit the 400 in production and widened the regex. It is also
 * what `/v1/models` advertises, so a consumer can choose loose JSON up front instead
 * of discovering the ceiling from a failure.
 */
export type SchemaSupport = 'full' | 'limited' | 'none';

export interface VendorModelEntry {
  id: string;
  label: string;
  brand: string;
  tier: AiModelTier;
  /** Optional shape capabilities for capability-aware routing. Absent = unknown
   *  (the legacy literal-id sets still apply for OpenRouter models). */
  capabilities?: AiCapability[];
  /** This model's strict-`json_schema` ceiling, when it differs from its vendor's
   *  default ({@link VendorModule.schemaDialect}.strictSchema). Absent = inherit. */
  strictSchema?: SchemaSupport;
  /** Optional max context window (tokens). Absent = unknown/large. Small-window
   *  models (e.g. some Cloudflare checkpoints at 24K-32K) must NOT lead a coding
   *  pool — a coding context routinely exceeds that and the model 413s; ordering by
   *  this keeps big-window coders first, and a 413 cascades (see CASCADE_STATUSES). */
  contextWindow?: number;
  /**
   * Ids (in this vendor's own namespace) that THIS entry replaces. The registry folds
   * every catalog's `supersedes` into the ONE rewrite map (`catalogSupersessions`),
   * so a stored pin, a caller hint, or a seed constant naming an old id dispatches the
   * successor. A model release is therefore one catalog edit: add the new entry and
   * list what it replaces here — nothing outside the vendor file names the version.
   * Same vendor, same tier family only (Opus → Opus): a silent tier change is worse
   * than a 404.
   */
  supersedes?: readonly string[];
  /** `false` keeps this one entry out of the auto-selected pools while its vendor
   *  auto-routes — a model a caller may pin (and the catalog must recognise) but the
   *  cascade must never fall onto on its own (e.g. an ULTRA-priced Opus on OpenRouter). */
  autoRoute?: false;
  /**
   * The open-weights model this entry serves, as a vendor-neutral key
   * (`deepseek-v4-flash`, `gemma-4-31b-it`). Two entries with the same key are TWINS —
   * the same model behind different vendors — so the chain can try the cheaper one
   * first (`freeTier.ts` `preferFreeTwins`). Declared only where the weights are known
   * to match; absent = no twin. Quantization variants of one model (fp8) count as twins.
   */
  weights?: string;
}

/** A vendor's current flagship models, as ROUTED ids (prefix included, exactly what a
 *  caller sends). `agentic` leads tool-driven coding turns; `chat` leads plain turns. */
export interface VendorFlagships {
  agentic: string;
  chat: string;
  /**
   * Stronger coders this vendor serves only on SOME plans, as routed ids. They are never
   * the default lead — a lower-tier account would answer them with a refusal the cascade
   * reads as a bad credential — but a tenant who selects one (provider model choice) is
   * running a real coder, and coder recognition must say so rather than reporting the run
   * as degraded onto a backstop.
   */
  gatedCoders?: readonly string[];
}

export interface VendorModule {
  id: VendorId;
  apiKeyFrom(env: VendorEnv): string | null;
  catalog: ReadonlyArray<VendorModelEntry>;
  /**
   * This vendor's flagships — the ONE declaration every "the current best model of
   * vendor X" list derives from (connected-account seeds, coder recognition, the
   * coding fallback tail, `/v1/models`). Absent = the vendor has no flagship role.
   * Each id must route to this vendor and name a catalog entry (guarded by test).
   */
  flagships?: VendorFlagships;
  tierFor(modelId: string): AiModelTier;
  call(params: VendorCallParams): Promise<VendorCallResult>;
  /** Optional streaming variant. Vendors that omit this are skipped during streaming dispatch. */
  callStream?(params: VendorCallParams): Promise<VendorStreamResult>;
  /**
   * Whether this vendor's models may be AUTO-SELECTED into the gateway's failover
   * pools (FREE/PRO). Default `true`. Set `false` for a vendor that should only ever
   * run when a caller hard-pins it with an explicit `<vendor>/<id>` prefix — e.g.
   * a local/self-hosted-style runtime (Ollama) that is not a reliable cloud coding
   * backend and must never be the model a cloud agent silently cascades onto.
   * Excludes the vendor from `autoRoutableModelsByTier` (the pool composer) WITHOUT
   * removing it from the catalog, so explicit `ollama/<id>` pins still resolve.
   */
  autoRoute?: boolean;
  /**
   * Whether this vendor can execute FUNCTION/TOOL CALLING at all. Default `true`.
   *
   * Set `false` for a backend that has no tool-call machinery whatsoever (our own
   * `evermind` SSM: it generates raw text and cannot emit structured `tool_calls`).
   * A tool-less vendor that is handed `tools` does not fail — it just answers in
   * prose — so an agent loop pinned to it NARRATES the calls it can never make and
   * silently does no work. That is not a model quirk to diagnose after the fact; it
   * is a routing error, so this flag is the ONE declaration every caller consults
   * via `modelSupportsTools` (registry) before pinning a model onto
   * a tool-driven run, and the vendor itself hard-rejects a tool-bearing request.
   */
  supportsTools?: boolean;
  /**
   * Per-vendor JSON-Schema dialect compatibility. When set, the gateway strips
   * `stripKeywords` from a consumer-supplied `response_format.json_schema.schema`
   * before forwarding to this vendor — because the vendor's strict-mode validator
   * rejects those draft-07 keywords with a 400 (e.g. Cerebras rejects
   * `maxLength`/`format`/`pattern`/…). Absent = permissive vendor (strip nothing).
   *
   * This replaces the old hardcoded `STRICT_VENDORS`/`STRIPPED_KEYWORDS` literals
   * in `jsonSchemaSanitize.ts` — a stricter future vendor declares its own set
   * here instead of editing the sanitizer (see jsonSchemaSanitize.ts).
   */
  schemaDialect?: {
    stripKeywords: readonly string[];
    /** Force `additionalProperties: false` onto every object-typed node of a caller
     *  schema — the vendor's structured-output compiler requires closed objects
     *  (Anthropic). See `SchemaDialect` in jsonSchemaSanitize.ts. */
    closeObjects?: boolean;
    /** Vendor-wide strict-`json_schema` ceiling. Absent = 'full'. A per-model entry
     *  may override it — an aggregator like OpenRouter is 'full' overall while the
     *  Gemini models it routes are 'limited', because the ceiling belongs to the
     *  DECODER, not to the vendor that fronts it. */
    strictSchema?: SchemaSupport;
  };
  /**
   * This vendor's per-ATTEMPT deadline, as data. The plan sets one budget for a whole
   * dispatch (the free plan's fast-fail 15s, the paid default 25s), which is right for a
   * small free model and wrong for a frontier one: a thinking Opus turn or a 550B NIM
   * model legitimately needs longer than 15s to first byte, and a strict-pinned turn has
   * no fallback, so the plan's timeout BECOMES the failure. A declared budget is a FLOOR
   * on that attempt only — it raises the plan budget for this model and never lowers a
   * caller's longer one — and is clamped to `MAX_DECLARED_ATTEMPT_TIMEOUT_MS`. It bounds
   * the time to the response HEADERS (see `fetchWithVendorTimeout`), so on a streaming
   * call it only lengthens the wait for the first byte.
   *
   * `byModel` keys are this vendor's own (un-prefixed) model ids; `default` covers the
   * rest. Absent = the plan budget applies unchanged. Resolved by `vendors/attemptTimeout.ts`.
   */
  attemptTimeoutMs?: {
    default?: number;
    byModel?: Readonly<Record<string, number>>;
  };
  /**
   * Whether this vendor's upstream REFUSES the Worker's own egress and must therefore
   * be called from the tenant's connected runtime when one is available — see
   * {@link VendorEgress}. Default `false`.
   *
   * The flag is what stops a tenant's laptop becoming the route for all LLM traffic:
   * `dispatchInternal` attaches the egress transport ONLY to a module that declares
   * this, so every other vendor keeps calling `fetch` from the Worker.
   *
   * With no runtime online, a declaring vendor is SKIPPED (`skippedNoEgress`) rather
   * than attempted directly. There is nothing optimistic about trying: this registry
   * only ever runs in the Worker, so the direct path is always the same egress the
   * provider already refuses — Kimi's edge 403s before reading the key, and a private
   * Ollama/FreeToken address is unroutable by definition. Attempting it spent a
   * subrequest to learn nothing and, because 403 classifies as `not_entitled`, painted
   * a VALID connected account as broken and mailed its owners about it.
   */
  requiresLocalEgress?: boolean;
  /**
   * Whether this vendor's endpoint honours the caller's `prompt_cache_key` (an OpenAI
   * prompt-cache routing hint every Brain client sends). Read by every body builder: the
   * chat-completions builder (`buildOpenAIChatBody`, via the factory or the module's own
   * call), the Responses builder (`buildResponsesBody` — openai-codex, xai-oauth) and
   * Ollama's native builder. Absent / `false` = the field is DROPPED: Google's
   * OpenAI-compatible endpoint 400s any unknown field (`Unknown name "prompt_cache_key"`),
   * so a vendor that has not been checked must never receive it. Opt in only for a vendor
   * verified to accept it. The rule lives in `types/promptCacheKey.ts`.
   */
  acceptsPromptCacheKey?: boolean;
  /**
   * The vendor's body builder sends NO output ceiling upstream (openai-codex, xai-oauth: the Responses
   * builder never sends `max_output_tokens`). Read by `vendorOutputCeiling`, so the gateway never names
   * a ceiling the vendor was not held to (a turn past it is not "cut off").
   */
  omitsMaxOutputTokens?: boolean;
  /**
   * Whether this vendor's model runs on the tenant's OWN hardware (their agent host or LAN):
   * a self-hosted engine, no provider cloud, no per-token price. Default `false`.
   *
   * NOT the same as {@link requiresLocalEgress}, which only says the upstream refuses the
   * Worker's egress: Kimi requires local egress yet runs on kimi.ai's cloud, and its call is
   * priced (a BYO subscription may be $0, but it is not "on your machine"). The review's
   * cost estimate reads this flag, and only this one, to say "runs on your local model".
   */
  runsOnDevice?: boolean;
  /**
   * The model ids THIS credential can call, read live from the vendor's OpenAI-style
   * `GET /models`. Optional: only a vendor that declares it is asked (see
   * `providerModelCatalog`), because a provider without the route answers 404 and its
   * static catalog is then the only honest list. Throws on failure — the caller decides
   * what an unreadable list means.
   */
  listModels?(apiKey: string): Promise<string[]>;
}
