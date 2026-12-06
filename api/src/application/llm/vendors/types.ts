import { reportCaughtError } from '../../observability/caughtErrorReporter';
/**
 * Multi-vendor LLM gateway — type system, error classes, and shared transport.
 *
 * A `VendorModule` is the canonical extension point: each provider (OpenRouter,
 * Cerebras, Ollama, …) ships exactly one of these and the registry derives
 * everything else (catalog, tier classification, cross-vendor cascade).
 *
 * Adding a new vendor:
 *   1. Add the literal id to `VendorId`.
 *   2. Add a `<NAME>_API_KEY` field to `VendorEnv`.
 *   3. Implement a `VendorModule` and register it in `vendors/registry.ts`.
 */

import { applyPromptCaching } from '../promptCaching';
import type { ReasoningParamOpts } from '../reasoningCapability';
import { readUsageFields } from '@seanhogg/builderforce-memory/wire';
import { createSseFrameParser } from '@builderforce/agent-tools/a2a/sse';
import { parseSseFrameJson } from '../sseJsonFrames';

import type { AgentExecParams } from '@builderforce/agent-tools';
import type { ModelTier } from '@builderforce/model-catalog';
import { needsMessageShapeSanitizing, sanitizeMessageShape, type ChatMessageLike } from '../messageShapeSanitizer';

export type VendorId =
  // ── Bespoke wire-format vendors (hand-rolled modules)
  | 'openrouter' | 'cerebras' | 'ollama' | 'ollama-local' | 'nvidia' | 'googleai' | 'cloudflare' | 'anthropic' | 'openai-codex' | 'xai-oauth'
  // ── A tenant's OWN FreeToken engine. OpenAI-wire (so it reuses the shared body +
  //    SSE helpers) but self-hosted like `ollama-local`, so its base URL and model
  //    arrive in the same `<apiKey>::<baseUrl>::<model>` sentinel — which is why it is
  //    a small bespoke module rather than a `createOpenAICompatibleVendor` call (that
  //    factory bakes in ONE fixed vendor host).
  | 'freetoken'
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

/**
 * Subset of bindings the vendor modules read. The proxy service is responsible
 * for picking the correct OpenRouter key for the active plan (Free vs Pro)
 * and synthesizing this env per call — vendors don't know about plans.
 */
export interface VendorEnv {
  OPENAI_CODEX_AUTH?: string | null;
  XAI_OAUTH_TOKEN?: string | null;
  OPENROUTER_API_KEY?: string | null;
  /** Optional per-model tenant OpenRouter keys. Keys are indexed by the BARE
   * OpenRouter model id (`anthropic/claude-...`). The registry resolves this
   * before the shared key so several named connections can safely use different
   * OpenRouter accounts in one cascade. */
  OPENROUTER_MODEL_KEYS?: Readonly<Record<string, string>> | null;
  CEREBRAS_API_KEY?: string | null;
  OLLAMA_API_KEY?: string | null;
  /** BYO-only: a tenant's self-hosted Ollama connection, composed as
   *  `<apiKey>::<baseUrl>::<model>` by `ollamaLocal.ts`'s `apiKeyFrom`. There is no
   *  operator-level equivalent — this is the ONLY source, populated from the tenant's
   *  stored `ollama-local` provider row. See `ollamaLocal.ts` for the wire format and
   *  why the call rides `requiresLocalEgress`. */
  OLLAMA_LOCAL_CONFIG?: string | null;
  /** BYO-only: a tenant's self-hosted FreeToken engine, composed as
   *  `<apiKey>::<baseUrl>::<model>` by `freetoken.ts`'s `apiKeyFrom` — the same
   *  three-field sentinel `ollamaLocal.ts` uses, for the same reason (the registry's
   *  `apiKeyFrom` contract is a single string). Populated only from the tenant's stored
   *  `freetoken` provider row; there is no operator-level equivalent. */
  FREETOKEN_CONFIG?: string | null;
  NVIDIA_API_KEY?: string | null;
  /** Google AI (Gemini) API key — direct call to generativelanguage.googleapis.com.
   *  Powers the gateway's premium fallback at the tail of every cascade. */
  GOOGLE_API_KEY?: string | null;
  /** Anthropic (Claude) API key — direct call to api.anthropic.com/v1/messages.
   *  The last-resort reliability floor for cloud CODING runs: when every
   *  OpenRouter-routed paid coder is unreachable, the coding cascade falls back to
   *  Claude directly on this key (claude-sonnet-5 → claude-opus-4-8). */
  CLAUDE_API_KEY?: string | null;
  /** A connected tenant's Claude Pro/Max SUBSCRIPTION access token (OAuth). When
   *  set, the `anthropic` vendor authenticates with `Authorization: Bearer` + the
   *  oauth beta header + the Claude Code system prompt instead of `x-api-key`, so
   *  the cascade's direct-Claude calls ride the tenant's OWN subscription ($0 to
   *  us) rather than the operator's metered `CLAUDE_API_KEY`. Synthesized per
   *  request by `LlmProxyService` from `resolveAnthropicOAuthToken`; absent for
   *  tenants who didn't connect a subscription (behaviour unchanged). */
  CLAUDE_OAUTH_TOKEN?: string | null;
  /** Cloudflare Workers AI token — `cfut_*` auth header for `/ai/run/...` calls. */
  CLOUDFLARE_AI_API_TOKEN?: string | null;
  /** Cloudflare account id — embedded in the endpoint URL
   *  (`/client/v4/accounts/<id>/ai/run/<model>`). Not a token, despite needing
   *  to live alongside one in the Worker secrets; we accept it under the env
   *  name the operator gave us. */
  CLOUDFLARE_ACCOUNT_ID?: string | null;

  // ──────────────────────────────────────────────────────────────────────────
  // OpenAI-compatible commercial vendor keys. Each powers one
  // `createOpenAICompatibleVendor(...)` module; absent → that vendor is simply
  // skipped by the cascade (key-bound check). Set via `wrangler secret put`.
  // The index signature lets the shared factory read `env[apiKeyEnv]` by name
  // without a cast while these named fields keep the documented surface honest.
  // ──────────────────────────────────────────────────────────────────────────
  /** OpenAI — api.openai.com/v1 (GPT-4o, o-series, etc.). */
  OPENAI_API_KEY?: string | null;
  /** Groq — api.groq.com/openai/v1 (LPU-accelerated Llama/Qwen/Kimi). */
  GROQ_API_KEY?: string | null;
  /** DeepSeek — api.deepseek.com/v1 (deepseek-chat / deepseek-reasoner). */
  DEEPSEEK_API_KEY?: string | null;
  /** Mistral La Plateforme — api.mistral.ai/v1. */
  MISTRAL_API_KEY?: string | null;
  /** Together AI — api.together.xyz/v1. */
  TOGETHER_API_KEY?: string | null;
  /** Fireworks AI — api.fireworks.ai/inference/v1. */
  FIREWORKS_API_KEY?: string | null;
  /** DeepInfra — api.deepinfra.com/v1/openai. */
  DEEPINFRA_API_KEY?: string | null;
  /** xAI (Grok) — api.x.ai/v1. */
  XAI_API_KEY?: string | null;
  /** Perplexity — api.perplexity.ai. */
  PERPLEXITY_API_KEY?: string | null;
  /** Moonshot AI (Kimi) Open Platform — api.moonshot.ai/v1 (international), with
   *  api.moonshot.cn/v1 (China) resolved automatically when the key is rejected there. */
  MOONSHOT_API_KEY?: string | null;
  /** Kimi Code subscription — `KIMI_CODE_API_BASE_URL` in `@builderforce/kimi-oauth` (not interchangeable with Moonshot keys). */
  KIMI_CODE_API_KEY?: string | null;
  QWEN_API_KEY?: string | null;
  /** Hyperbolic — api.hyperbolic.xyz/v1. */
  HYPERBOLIC_API_KEY?: string | null;
  /** Novita AI — api.novita.ai/v3/openai. */
  NOVITA_API_KEY?: string | null;
  /** SambaNova Cloud — api.sambanova.ai/v1. */
  SAMBANOVA_API_KEY?: string | null;
  /** Lepton AI — *.lepton.run / api.lepton.ai. */
  LEPTON_API_KEY?: string | null;
  /** Anyscale Endpoints — api.endpoints.anyscale.com/v1. */
  ANYSCALE_API_KEY?: string | null;
  /** OctoAI — text.octoai.run/v1. */
  OCTOAI_API_KEY?: string | null;
  /** Featherless AI — api.featherless.ai/v1. */
  FEATHERLESS_API_KEY?: string | null;
  /** Inference.net — api.inference.net/v1. */
  INFERENCENET_API_KEY?: string | null;
  /** Targon (Manifold) — api.targon.com/v1. */
  TARGON_API_KEY?: string | null;
  /** Avian.io — api.avian.io/v1. */
  AVIAN_API_KEY?: string | null;
  /** Nebius AI Studio — api.studio.nebius.com/v1. */
  NEBIUS_API_KEY?: string | null;
  /** Baseten — inference.baseten.co/v1. */
  BASETEN_API_KEY?: string | null;
  /** Lambda Inference — api.lambda.ai/v1. */
  LAMBDA_API_KEY?: string | null;
  /** Kluster.ai — api.kluster.ai/v1. */
  KLUSTERAI_API_KEY?: string | null;
  /** Parasail — api.parasail.io/v1. */
  PARASAIL_API_KEY?: string | null;
  /** nScale — inference.api.nscale.com/v1. */
  NSCALE_API_KEY?: string | null;
  /** Chutes AI — llm.chutes.ai/v1. */
  CHUTES_API_KEY?: string | null;
  /** AI21 (Jamba) — api.ai21.com/studio/v1. */
  AI21_API_KEY?: string | null;
  /** SiliconFlow — api.siliconflow.com/v1. */
  SILICONFLOW_API_KEY?: string | null;
  /** MiniMax — api.minimax.io/v1. */
  MINIMAX_API_KEY?: string | null;
  /** Cohere — api.cohere.com/compatibility/v1 (Command R/R+/A, OpenAI-compatible). */
  COHERE_API_KEY?: string | null;
  /** Azure OpenAI resource key — paired with `AZURE_OPENAI_ENDPOINT` below,
   *  composed into one sentinel by `azureOpenai.ts`'s `apiKeyFrom`. */
  AZURE_OPENAI_API_KEY?: string | null;
  /** Azure OpenAI's FULL chat-completions URL for the configured deployment,
   *  including `?api-version=…` — this is per-resource, not a fixed host, so it
   *  cannot be a static `baseUrl` like the OpenAI-compatible factory vendors. */
  AZURE_OPENAI_ENDPOINT?: string | null;
  /** Amazon Bedrock — paired with SECRET_ACCESS_KEY + REGION below, composed
   *  into one sentinel by `amazonBedrock.ts`'s `apiKeyFrom`. */
  AWS_BEDROCK_ACCESS_KEY_ID?: string | null;
  AWS_BEDROCK_SECRET_ACCESS_KEY?: string | null;
  /** e.g. `us-east-1` — embedded in the Bedrock host and the SigV4 credential scope. */
  AWS_BEDROCK_REGION?: string | null;
  /** Meta AI (MUSE) — api.meta.ai/v1. BYO-only: populated exclusively from a
   *  tenant's connected Meta AI provider key (settings → Bring your own models).
   *  No operator-level key exists; when unset the `meta` vendor is skipped by the
   *  cascade exactly like any other unbound vendor. */
  META_API_KEY?: string | null;
}

export interface VendorCallParams {
  apiKey: string;
  model: string;
  messages: Array<Record<string, unknown>>;
  tools?: unknown[];
  toolChoice?: unknown;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  /** Vendor-specific passthrough. Last write wins over the standard fields above. */
  extraBody?: Record<string, unknown>;
  /**
   * Vendor-NEUTRAL reasoning intent (the `AgentExecParams` lever a persona or the
   * client's `reasoning: { level }` produced) — NOT a pre-computed vendor param.
   *
   * A dispatch carries a model CHAIN, and `dispatchInternal` walks it on failover, so a
   * param derived once from the chain head would ride onto whatever model the cascade
   * lands on (a Cloudflare/deepseek/qwen coder would 400 on Anthropic `thinking`).
   * Carrying the INTENT instead lets the chain walk derive the CORRECT param per
   * candidate via the single `reasoningParamsForModel` mapping, merging it into that one
   * attempt's `extraBody` — and emitting nothing at all for a family that doesn't
   * support reasoning. `dispatchInternal` CONSUMES this field: it is stripped before the
   * vendor call, so no `VendorModule` ever receives it.
   */
  reasoningIntent?: { execParams: AgentExecParams } & ReasoningParamOpts;
  /** Prompt-cache breakpoint retention for caching-capable (Anthropic-family)
   *  models: `'5m'` (default ephemeral) or `'1h'` (long retention, ~2x write
   *  cost). Carried from a caller's `_builderforce.cacheTtl` hint; only the
   *  OpenRouter module honours it (other vendors cache implicitly / ignore it). */
  cacheTtl?: '5m' | '1h';
  /** Sent as `X-Title` header for OpenRouter analytics; ignored by other vendors. */
  title?: string;
  /** Per-vendor-call deadline. Overrides `DEFAULT_VENDOR_CALL_TIMEOUT_MS` when
   *  set — used by the premium routing path so PREMIUM-tier models that legitimately
   *  take 30–50s (long-context tailoring, structured extraction) don't get
   *  killed by the free-tier 25s budget. */
  timeoutMs?: number;
  /** Optional caller cancellation. When this aborts (e.g. an execution is
   *  cancelled mid-run), the in-flight fetch is aborted and the cascade stops
   *  (RequestAbortedError) instead of failing over and spending more tokens.
   *  Undefined for normal traffic — behavior is unchanged. */
  signal?: AbortSignal;
  /** R2 artifact store, threaded through dispatch for the `evermind` vendor so
   *  it can load a published `.evermind` model. Undefined for all HTTP vendors
   *  (they reach their backend over the network, not R2). */
  uploads?: import('../evermindRuntime').ArtifactStore;
  /** Where the `xai-oauth` vendor keeps Grok's encrypted reasoning between the turns of
   *  a tool loop (`reasoningReplay.ts`). Every other vendor ignores it; absent when the
   *  platform cache is unbound, which only loses that continuity. */
  reasoningReplay?: import('./reasoningReplay').ReasoningReplayStore;
  /** The tool-choice confidence bar in force for this request, already resolved from
   *  the environment by dispatch. Threaded rather than read here because vendors are
   *  deliberately env-free — the same reason `uploads` is passed in. Absent ⇒ the
   *  vendor's shipped default. */
  toolChoiceMinMargin?: number;
  /** Perform this vendor's HTTP call from somewhere OTHER than the Worker — see
   *  {@link VendorEgress}. Only ever attached to vendors that declare
   *  {@link VendorModule.requiresLocalEgress}; every other vendor calls `fetch`
   *  directly, exactly as before. */
  egress?: VendorEgress;
  /** Handed the upstream response's headers the moment they arrive — a success or a
   *  refusal alike — so the gateway can read how much of the ACCOUNT's quota is left
   *  (`providerHeadroom.ts`). Set per attempt by `dispatchInternal`; absent = unread. */
  observeHeaders?: (headers: Headers) => void;
}

/** Hand a response's headers to an observer without letting it touch the call it observes. */
export function observeUpstream(observe: ((headers: Headers) => void) | undefined, response: Response): void {
  if (!observe) return;
  try {
    observe(response.headers);
  } catch (error) { /* advisory — reading quota headers never fails a call */
    reportCaughtError(error, { source: 'application/llm/vendors/types.ts', operation: 'observeUpstream' });
  }
}

/**
 * An alternate origin for a vendor's HTTP call.
 *
 * Some providers refuse the Worker itself, not our credentials: Kimi Code's edge
 * returns an HTML 403 to the Cloudflare Workers egress before the API ever reads the
 * key — the identical request from an ordinary machine gets a clean JSON answer. No
 * header can fix that, and impersonating an approved first-party client is off the
 * table, so the only honest remedy is to make the request from a machine the provider
 * does not refuse: the tenant's OWN connected runtime, which is the personal
 * interactive client a Kimi Code subscription is licensed for in the first place.
 *
 * The port is deliberately `fetch`-shaped so it drops into
 * {@link fetchWithVendorTimeout} without the surrounding status ladder, timeout
 * handling, or error classification knowing anything about it. An implementation
 * MUST resolve to a normal `Response` (any status) or reject like `fetch` would.
 */
export type VendorEgress = (endpoint: string, init: RequestInit, signal: AbortSignal) => Promise<Response>;

export interface VendorUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  /**
   * Prompt-cache breakdown (when the upstream is a caching provider, e.g.
   * Anthropic via OpenRouter). `cache_read_tokens` are billed at ~10% of the
   * input rate, `cache_creation_tokens` at ~125%; persisting them separately
   * lets cost accounting reflect the discount instead of charging cached input
   * at full rate. Subset of `prompt_tokens` (OpenAI shape) — not additive to it.
   */
  cache_read_tokens?: number;
  cache_creation_tokens?: number;
  /** Hidden reasoning tokens — a SUBSET of `completion_tokens`, not additive. Absent
   *  when the vendor reports no split (Anthropic counts thinking inside output). */
  reasoning_tokens?: number;
  /** The vendor's own billed cost of the call, in USD (OpenRouter's `usage.cost`). */
  billed_cost_usd?: number;
}

export interface VendorCallResult {
  raw: unknown;
  content: string;
  usage?: VendorUsage;
}

export interface VendorStreamResult {
  /** OpenAI-compatible SSE Response. The body has been validated against
   *  first-chunk embedded errors before this resolves. */
  response: Response;
}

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
   * every catalog's `supersedes` into the ONE rewrite map ({@link catalogSupersessions}),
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
   * via {@link import('./registry').modelSupportsTools} before pinning a model onto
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

export type ResponseParser = (raw: unknown) => {
  content: string;
  usage?: VendorUsage;
};

// ---------------------------------------------------------------------------
// Default response parser (OpenAI chat-completions shape)
// ---------------------------------------------------------------------------

export const parseOpenAIResponse: ResponseParser = (raw) => {
  const r = raw as { choices?: Array<{ message?: { content?: unknown } }>; usage?: unknown };
  return {
    content: String(r?.choices?.[0]?.message?.content ?? ''),
    usage: pickUsage(r?.usage),
  };
};

/**
 * Detect a 200 OK with no usable content. Some free-tier upstreams accept a
 * request, take 10–20s, and return `choices[0].message.content === ""` with
 * no error code — looks like success but isn't. Tool-call-only responses
 * (`message.tool_calls` populated, `content` empty/null) are legitimate and
 * must NOT be classified as empty.
 *
 * Used by the dispatcher to convert these into `VendorRetryableError` so the
 * cascade advances and a cooldown is recorded — keeping bad-but-200 models
 * out of rotation for the standard `embedded` window (5 min).
 */
export function isEmptyChatResponse(result: VendorCallResult): boolean {
  if (result.content.trim().length > 0) return false;
  const raw = result.raw as { choices?: Array<{ message?: { tool_calls?: unknown[] } }> } | null;
  const toolCalls = raw?.choices?.[0]?.message?.tool_calls;
  if (Array.isArray(toolCalls) && toolCalls.length > 0) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Token-usage normalization (handles both OpenAI prompt_tokens/completion_tokens
// and Anthropic-style input_tokens/output_tokens vendors emit)
// ---------------------------------------------------------------------------

/** A vendor `usage` object of either wire shape in the gateway's snake_case form.
 *  The reading (which field wins, absent vs zero, where cache reads hide) is the
 *  package's `readUsageFields` — the one its bridges meter with. */
export function pickUsage(u: unknown): VendorUsage {
  const f = readUsageFields(u);
  const out: VendorUsage = {};
  if (f.promptTokens        !== undefined) out.prompt_tokens         = f.promptTokens;
  if (f.completionTokens    !== undefined) out.completion_tokens     = f.completionTokens;
  if (f.totalTokens         !== undefined) out.total_tokens          = f.totalTokens;
  if (f.cacheReadTokens     !== undefined) out.cache_read_tokens     = f.cacheReadTokens;
  if (f.cacheCreationTokens !== undefined) out.cache_creation_tokens = f.cacheCreationTokens;
  // Read through a structural view: `reasoningTokens` joins the package's `UsageFields`
  // in the next @seanhogg/builderforce-memory release, and this keeps the gateway
  // compiling against either side of that dependency bump (absent ⇒ not reported).
  const reasoning = (f as { reasoningTokens?: number }).reasoningTokens;
  if (reasoning !== undefined) out.reasoning_tokens = reasoning;
  // OpenRouter bills in USD and reports it as `usage.cost` when asked (`usage: { include: true }`).
  const billed = u && typeof u === 'object' ? (u as { cost?: unknown }).cost : undefined;
  if (typeof billed === 'number' && Number.isFinite(billed) && billed >= 0) out.billed_cost_usd = billed;
  return out;
}

// ---------------------------------------------------------------------------
// Errors — drive vendor cascade behavior
// ---------------------------------------------------------------------------

/**
 * Recoverable error: caller should try the next model/vendor in the chain.
 * Status semantics:
 *   0           — network / fetch threw (DNS, TLS, connection reset, etc.)
 *   401, 403    — auth issue (logged to console.error and cascaded — config bug, not "bad payload")
 *   404, 408    — model removed / request timeout
 *   429         — rate limit
 *   5xx         — provider outage
 *   200 + error — provider returned a 200 with `{error: ...}` in the body or first SSE chunk
 */
export class VendorRetryableError extends Error {
  /** Vendor identifier as a string label so this class can be shared between
   *  the chat surface (`VendorId`) and the image surface (`ImageVendorId`)
   *  without the union pulling image ids into the chat registry's
   *  `Record<VendorId, VendorModule>` lookup. */
  public readonly vendorId: string;
  public readonly status: number;
  public readonly model: string;
  /** Redacted evidence about the upstream response — see {@link UpstreamDiagnostic}.
   *  Set by the transport on its way out, absent for errors thrown before a
   *  response existed (timeout, network). */
  public diagnostic?: UpstreamDiagnostic;
  constructor(vendorId: string, model: string, status: number, message: string) {
    super(`[${vendorId}/${model}] ${status}: ${message}`);
    this.name = 'VendorRetryableError';
    this.vendorId = vendorId;
    this.status = status;
    this.model = model;
  }
}

/**
 * Non-recoverable error: bubbles up to the caller. Cascading won't help — the
 * payload itself is bad. Currently only HTTP 400.
 */
export class VendorFatalError extends Error {
  public readonly vendorId: string;
  public readonly status: number;
  /** See {@link VendorRetryableError.diagnostic}. */
  public diagnostic?: UpstreamDiagnostic;
  constructor(vendorId: string, status: number, message: string) {
    super(`[${vendorId}] ${status}: ${message}`);
    this.name = 'VendorFatalError';
    this.vendorId = vendorId;
    this.status = status;
  }
}

/**
 * Schema-shape rejection: the upstream refused the request because the supplied
 * `response_format.json_schema` is too complex for ITS constrained-decoding
 * engine — Gemini's "too many states for serving" / "schema is too complex" is
 * the canonical case, but OpenAI-shaped vendors emit analogous
 * `response_format.json_schema` / "schema is invalid" 400s. This is NOT a
 * malformed request (the JSON-Schema is valid) and NOT a model-health problem
 * (a different vendor with a higher/absent ceiling can serve the SAME schema),
 * so the dispatcher CASCADES on it like a retryable error — but tags the attempt
 * as `kind: 'schema'` and carries the upstream status, so that when EVERY
 * candidate rejects the same schema the proxy can surface a deterministic,
 * TERMINAL 4xx (`schema_too_complex`) instead of a misleading 429 that invites a
 * doomed retry loop. Distinct from {@link VendorFatalError} (genuine 400 bad
 * payload) and {@link VendorRetryableError} (transient/rate-limit) so the
 * dispatcher can classify it without sniffing the message a second time.
 */
export class VendorSchemaError extends Error {
  public readonly vendorId: string;
  public readonly model: string;
  /** The real upstream HTTP status (usually 400) before the gateway normalized
   *  it to the 422 request-error class. Surfaced as `FailoverEvent.upstreamStatus`. */
  public readonly status: number;
  /** See {@link VendorRetryableError.diagnostic}. */
  public diagnostic?: UpstreamDiagnostic;
  constructor(vendorId: string, model: string, status: number, message: string) {
    super(`[${vendorId}/${model}] schema_too_complex (upstream ${status}): ${message}`);
    this.name = 'VendorSchemaError';
    this.vendorId = vendorId;
    this.model = model;
    this.status = status;
  }
}

/**
 * Worker-runtime exhaustion: the Cloudflare Worker that's running the gateway
 * has hit its per-invocation subrequest cap (50 on free, 1000 on paid). Every
 * subsequent `fetch()` from the same isolate will throw the same error, so
 * advancing the cascade is *guaranteed* to waste 4–6 more attempts on
 * identical 0ms-failures. The dispatcher must short-circuit on this error,
 * surface a distinct envelope to the caller, and SKIP cooldown writes
 * (which are themselves subrequests that would compound the problem).
 *
 * Detected by substring match in `fetchWithVendorTimeout` because the
 * runtime's exception is a plain `Error` whose message is the only
 * machine-readable signal. The substring `Too many subrequests by single
 * Worker invocation` is the canonical phrasing as of the 2026-05-26
 * production trace `llm-2cc6ba1b-...`.
 */
export class WorkerSubrequestExhaustedError extends Error {
  public readonly vendorId: string;
  public readonly model: string;
  constructor(vendorId: string, model: string, message: string) {
    super(`[${vendorId}/${model}] worker subrequest cap exhausted: ${message}`);
    this.name = 'WorkerSubrequestExhaustedError';
    this.vendorId = vendorId;
    this.model = model;
  }
}

/**
 * Thrown when an EXTERNAL AbortSignal (caller cancellation, e.g. an execution
 * cancelled mid-run) aborts the in-flight vendor fetch — distinct from the
 * per-vendor *timeout* (which is a 408 VendorRetryableError that cascades). A
 * caller cancel must STOP the cascade, not fail over to the next model and keep
 * spending — so the dispatcher treats this like WorkerSubrequestExhaustedError:
 * record the attempt and bubble up immediately.
 */
export class RequestAbortedError extends Error {
  public readonly vendorId: string;
  public readonly model: string;
  constructor(vendorId: string, model: string) {
    super(`[${vendorId}/${model}] request aborted by caller`);
    this.name = 'RequestAbortedError';
    this.vendorId = vendorId;
    this.model = model;
  }
}

/** Detect Cloudflare's per-invocation subrequest cap exhaustion message.
 *  Single source of truth — the substring is also matched in tests. */
const SUBREQUEST_CAP_MARKER = 'Too many subrequests by single Worker invocation';
export function isSubrequestCapMessage(msg: string): boolean {
  return msg.includes(SUBREQUEST_CAP_MARKER);
}

/** Statuses that trigger cascade to the next model.
 *  410 (model retired) is here so a stale upstream catalog entry cannot abort
 *  the whole chain; the failed model is recorded and routing advances to a live
 *  candidate. 413 (payload/context too large) is here so a model whose context window the
 *  request exceeds (e.g. a 97K coding context hitting a 32K Cloudflare model →
 *  "exceeded this model context window limit") FAILS OVER to a bigger-window model
 *  instead of hard-failing the run. The pool is ordered big-window-first, so the
 *  cascade lands on a model that fits. */
export const CASCADE_STATUSES: ReadonlySet<number> = new Set<number>([
  404, 408, 410, 413, 429, 500, 502, 503, 504,
]);

export const AUTH_STATUSES: ReadonlySet<number> = new Set<number>([401, 403]);

/**
 * Response headers worth keeping off a FAILED upstream call — the correlation
 * identifiers a provider's own support team asks for first.
 *
 * Strictly an allowlist, and deliberately a narrow one: a diagnostic that a human
 * will paste into a partner ticket must not be able to carry a `set-cookie`, an
 * `authorization` echo, or anything else the upstream happened to reflect back.
 * Nothing here is secret — these are request ids, edge node ids, and timestamps.
 *
 * `cf-ray` / `server` earn their place because they are how you tell an EDGE
 * rejection from an API rejection: when a provider's CDN refuses a request before
 * the key is ever validated, the body is an HTML block page and these headers are
 * the only machine-readable evidence of who refused it. That distinction is
 * exactly what Kimi Code's hosted 403 turns on.
 */
const UPSTREAM_CORRELATION_HEADERS: readonly string[] = [
  'cf-ray', 'content-type', 'date', 'request-id', 'server', 'x-amzn-requestid',
  'x-envoy-upstream-service-time', 'x-msedge-ref', 'x-request-id', 'x-trace-id',
];

/**
 * Machine-readable evidence about ONE failed upstream call, safe to show an
 * operator and to attach — redacted — to a provider support ticket.
 *
 * Carries no request body, no prompt, and no credential: only where the call went,
 * what came back, and the identifiers needed to correlate it on the provider's side.
 */
export interface UpstreamDiagnostic {
  /** Origin + path of the endpoint called. Query string dropped — it can carry keys. */
  endpoint: string;
  /** The status the UPSTREAM returned, before any gateway normalization. */
  status: number;
  /** Allowlisted correlation headers, lowercased. */
  headers: Record<string, string>;
  /** True when the body was an HTML page rather than the provider's JSON error
   *  envelope — the signature of a CDN/WAF block that ran BEFORE the API saw the
   *  credential, which is a different problem from a rejected key. */
  edgeBlocked: boolean;
  /** The provider's OWN words about the failure — the error envelope's message, or the
   *  plain-text body when there is no envelope — whitespace-collapsed, bounded, and with
   *  anything credential-shaped masked. Absent for an HTML page (`edgeBlocked` already
   *  says what that is) and for an empty body.
   *
   *  The headers alone cannot tell a support desk WHICH refusal happened: a Qwen Token
   *  Plan 429 whose window is spent and a gateway throttle carry the identical status and
   *  correlation ids, and the trace an operator pasted for one of those was unanswerable
   *  without this line. */
  providerMessage?: string;
  observedAt: string;
}

const PROVIDER_MESSAGE_MAX_CHARS = 300;

/** Bearer values, prefixed API keys, and long opaque runs. A provider error message has no
 *  reason to echo a credential, but this string is pasted into a third party's ticket
 *  system, so anything that LOOKS like one is masked rather than trusted. A run must carry
 *  a digit to count: real keys do, and snake_case error codes (`token_quota_exceeded_…`)
 *  are exactly the words the message exists to keep. */
const CREDENTIAL_SHAPED = /\bBearer\s+\S+|\b(?:sk|pk|rk|xai)[-_](?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{12,}|(?=[A-Za-z0-9_+/=-]*\d)[A-Za-z0-9_+/=-]{32,}/gi;

function isHtmlBody(bodyText: string): boolean {
  return /^\s*(<!doctype\s+html|<html\b)/i.test(bodyText);
}

/** The provider's message out of a failed response body — see {@link UpstreamDiagnostic.providerMessage}. */
function redactedProviderMessage(bodyText: string): string | undefined {
  if (!bodyText.trim() || isHtmlBody(bodyText)) return undefined;
  let text: string;
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: unknown } | string; message?: unknown } | null;
    const envelope = parsed?.error;
    text = typeof envelope === 'string' ? envelope
      : typeof envelope?.message === 'string' ? envelope.message
      : typeof parsed?.message === 'string' ? parsed.message
      : bodyText;
  } catch {
    // Not JSON: a gateway or throttle answering in plain text IS the message.
    text = bodyText;
  }
  const flat = text.replace(/\s+/g, ' ').trim().replace(CREDENTIAL_SHAPED, '[redacted]');
  return flat ? flat.slice(0, PROVIDER_MESSAGE_MAX_CHARS) : undefined;
}

/** Capture the redacted diagnostic for a failed upstream response. */
function captureUpstreamDiagnostic(
  endpoint: string,
  status: number,
  responseHeaders: Headers,
  bodyText: string,
): UpstreamDiagnostic {
  const headers: Record<string, string> = {};
  for (const name of UPSTREAM_CORRELATION_HEADERS) {
    const value = responseHeaders.get(name);
    if (value) headers[name] = value.slice(0, 200);
  }
  let safeEndpoint = endpoint;
  try {
    const url = new URL(endpoint);
    safeEndpoint = `${url.origin}${url.pathname}`;
  } catch {
    // A non-URL endpoint is already opaque. Assign explicitly so this intentional
    // fallback remains visible to the silent-catch ratchet and future reviewers.
    safeEndpoint = endpoint;
  }
  const providerMessage = redactedProviderMessage(bodyText);
  return {
    endpoint: safeEndpoint,
    status,
    headers,
    edgeBlocked: isHtmlBody(bodyText),
    ...(providerMessage ? { providerMessage } : {}),
    observedAt: new Date().toISOString(),
  };
}

/**
 * Classify a failed upstream response and throw — carrying the redacted diagnostic on
 * whatever error `classify` raises.
 *
 * THE single seam every vendor's non-OK branch goes through. It exists because the
 * capture used to live only in the shared OpenAI-compatible transport: the hand-rolled
 * vendors (SuperGrok, Codex, Anthropic, Bedrock) threw bare errors, so their failed
 * "Test connection" rendered no trace at all and an operator had nothing to send xAI.
 * A new vendor that routes its failure through here gets the evidence for free; one
 * that throws directly is the gap this closed.
 */
export function throwWithUpstreamDiagnostic(
  endpoint: string,
  response: Pick<Response, 'status' | 'headers'>,
  bodyText: string,
  classify: () => never,
): never {
  const diagnostic = captureUpstreamDiagnostic(endpoint, response.status, response.headers, bodyText);
  try {
    classify();
  } catch (err) {
    throw withUpstreamDiagnostic(err, diagnostic);
  }
}

/** Attach `diagnostic` to a vendor error on its way out, so every throw site in the
 *  status ladder carries it without repeating the field at each `new`. Returns the
 *  error so callers can `throw withUpstreamDiagnostic(err, d)`. */
function withUpstreamDiagnostic(error: unknown, diagnostic: UpstreamDiagnostic): unknown {
  if (error instanceof VendorRetryableError
    || error instanceof VendorFatalError
    || error instanceof VendorSchemaError) {
    error.diagnostic = diagnostic;
  }
  return error;
}

/**
 * True when a non-OK 4xx body is a CAPACITY / BILLING / ACCOUNT condition — a
 * usage cap, spend limit, low credit balance, exhausted quota, unverified payment
 * method or a suspended/inactive account — rather than a malformed request.
 *
 * Several upstreams return these as HTTP **400** (not 429 or 402): Anthropic emits
 * `invalid_request_error` "You have reached your specified API usage limits" /
 * "Your credit balance is too low to access the Anthropic API", OpenAI-shaped
 * vendors use `insufficient_quota` / "exceeded your current quota", and Meta
 * answers "Billing verification failed. Please check your payment method."
 *
 * None are payload bugs — the *request* is fine and a DIFFERENT vendor can serve
 * it — so the cascade must fail over (and cool this vendor) instead of hard-failing
 * the run with a misleading 400. (Fix 1: a cloud coding run flooring onto the
 * direct-Anthropic backstop died with a fatal 400 when that account hit its monthly
 * usage cap, never failing over — execution #73. Fix 2: a tenant's Meta BYO account
 * failed billing verification and, because that 400 classified as request_error —
 * "the caller's bug" — every run routed to it died terminally with the account
 * FIRST in that tenant's BYO precedence, instead of standing the vendor down and
 * moving on — task 683, execution #4259.)
 *
 * The account-unusable half is deliberately grouped with capacity rather than with
 * `auth`: a dead payment method does not recover inside the 5-minute transient
 * window any more than a monthly cap does, and the capacity class already carries
 * the right response — a 60-minute backoff that trips the VENDOR cooldown on the
 * first strike, because one unusable account is unusable for every model on it.
 */
/**
 * Stable marker embedded in the retryable error a capacity/billing limit raises
 * ({@link throwClassified4xx}). The cooldown store keys off this exact substring
 * to give a capacity failure a LONG vendor backoff (a usage cap won't recover in
 * the 5-minute transient window), so the gateway stops re-hammering — and
 * re-spending on — a metered key that has hit its monthly limit. Shared so the
 * producer (here) and the classifier (cooldownStore.classifyFailure) can't drift.
 */
export const CAPACITY_LIMIT_MARKER = 'capacity/usage limit';

export function isCapacityLimitBody(text: string | undefined | null): boolean {
  if (!text) return false;
  return (
    /usage\s+limit|weekly\b[^.]{0,40}\blimit|hit\s+(?:your|the)\b[^.]{0,40}\blimit|credit\s+balance|extra\s+usage\s+credits|out\s+of\s+credits?\b|insufficient[_\s-]?quota|exceeded\s+your\s+(current\s+)?quota|(?:usage\s+)?allowance\b[^.]{0,30}\b(depleted|exhausted|used)|spend(ing)?\s+limit|billing\s+(hard\s+)?limit|reached\s+your[^.]*\blimit/i.test(text)
    || isAccountUnusableBody(text)
  );
}

/**
 * True when a 4xx body says the ACCOUNT itself cannot serve requests — billing
 * unverified, no payment method, subscription inactive, account suspended or
 * deactivated. Split out from the usage-cap patterns above because the two read
 * differently even though they earn the identical response (fail over + long
 * vendor cooldown), and because a reader tracing "why did my BYO key stop being
 * used" needs to find this list by name.
 *
 * Deliberately requires an explicit billing/account signal: a bare "invalid
 * request" or a validation error naming a parameter must stay a request_error, or
 * a genuine payload bug would be silently retried across every vendor in the chain.
 */
export function isAccountUnusableBody(text: string | undefined | null): boolean {
  if (!text) return false;
  return /billing\s+(verification|is\s+not|not)\b|verify\s+your\s+billing|payment\s+(method|details|information)|payment\s+required|add\s+a\s+payment|no\s+active\s+subscription|subscription\s+(has\s+)?(expired|inactive|cancell?ed)|account\b[^.]{0,24}?\b(suspended|deactivated|disabled|not\s+active|inactive)|not\s+been\s+activated|access\s+(is\s+)?(suspended|revoked)/i.test(
    text,
  );
}

/** Some OpenRouter upstreams report context-window overflow as HTTP 400 instead
 * of 413. The payload is valid for the gateway; a larger-window model can serve
 * it, so normalize this narrow message class to the existing 413 cascade path. */
export function isContextOverflowBody(text: string | undefined | null): boolean {
  if (!text) return false;
  return /context\s*(window|length)|maximum\s+context|too\s+many\s+tokens|prompt\s+is\s+too\s+long|input.*token.*(?:exceed|limit)|estimated\s+tokens.*exceed/i.test(text);
}

/**
 * Stable `reason` slug a schema-shape rejection carries through the cascade
 * ({@link VendorSchemaError} → `DispatchAttempt.reason` → `FailoverEvent.reason`
 * → the terminal `error.code`). Single source so the producer (the vendor
 * transport) and every downstream consumer (proxy envelope, SDK `classifyError`)
 * agree on the slug.
 */
export const SCHEMA_TOO_COMPLEX_REASON = 'schema_too_complex';

/**
 * True when a non-OK 4xx body (or a 200-embedded error) is the upstream
 * rejecting a `response_format.json_schema` as too complex for its constrained-
 * decoding engine, rather than a malformed request. Several upstreams surface
 * this differently:
 *   - Gemini (direct or via OpenRouter): `"too many states for serving"`,
 *     `"schema is too complex"`, `"exceeds the maximum number of ... states"`.
 *   - OpenAI-shaped vendors: `"response_format.json_schema"` invalid /
 *     `"schema is too large"` / `"too many enum values"` / constrained-decoding
 *     ceiling messages.
 * These are NOT payload bugs (the JSON-Schema is structurally valid) and a
 * DIFFERENT vendor can serve the SAME schema — so the cascade fails over, but
 * the proxy surfaces a deterministic TERMINAL `schema_too_complex` 4xx when
 * EVERY candidate rejects it (rather than a misleading 429). Deliberately narrow
 * so a generic `"invalid request"` 400 stays a normal request-error.
 */
export function isSchemaComplexityBody(text: string | undefined | null): boolean {
  if (!text) return false;
  // Must mention a schema/structured-output construct AND a complexity/limit
  // signal — keeps a plain malformed-payload 400 out of this bucket.
  const mentionsSchema = /schema|response_format|structured\s+output|constrained|grammar|states\s+for\s+serving/i.test(text);
  if (!mentionsSchema) return false;
  return /too\s+complex|too\s+many\s+states|too\s+many\s+enum|too\s+large|maximum\s+number\s+of|exceeds?\s+the\s+maximum|state\s+limit|nesting\s+(depth|too\s+deep)|too\s+deeply\s+nested/i.test(
    text,
  );
}

/**
 * Classify a would-be-FATAL 4xx the shared way and throw: a capacity/billing
 * limit ({@link isCapacityLimitBody}) becomes a **retryable** error tagged 429
 * so the cascade fails over to another vendor AND `recordFailure` cools this one
 * (a usage cap recovers later, exactly like a rate limit); a genuine malformed
 * request stays fatal. Single source so every vendor agrees on the boundary.
 * Always throws — return type `never`.
 */
export function throwClassified4xx(
  vendorId: string,
  model: string,
  status: number,
  errText: string,
): never {
  if (isContextOverflowBody(errText)) {
    throw new VendorRetryableError(vendorId, model, 413, `context window exceeded (upstream ${status}): ${errText.slice(0, 200)}`);
  }
  // Schema-too-complex is checked FIRST: it rides on a 400 (so the fatal branch
  // below would wrongly hard-fail the run) but a DIFFERENT vendor can serve the
  // same schema, so it must cascade — and carry the `schema` class so an
  // all-schema cascade surfaces a terminal `schema_too_complex` 4xx, not a 429.
  if (isSchemaComplexityBody(errText)) {
    throw new VendorSchemaError(vendorId, model, status, errText.slice(0, 240));
  }
  if (isCapacityLimitBody(errText)) {
    throw new VendorRetryableError(
      vendorId,
      model,
      429,
      `${CAPACITY_LIMIT_MARKER} (upstream ${status}): ${errText.slice(0, 200)}`,
    );
  }
  throw new VendorFatalError(vendorId, status, errText);
}

/**
 * Per-vendor-call timeout *default*. The caller (SDK) sets the *outer* deadline
 * for the whole request; this is the *inner* deadline for one vendor attempt.
 * When a vendor hangs (e.g. OpenRouter free-tier queueing under load), the
 * inner timeout fires first, the dispatcher advances to the next candidate,
 * and the caller still has budget left for another try.
 *
 * 25s gives a 60s outer-budget room for ~2 attempts (incl. retry overhead).
 *
 * Per-call override via `VendorCallParams.timeoutMs` — used by the premium
 * routing path to extend this to 60s for PREMIUM-tier models that legitimately
 * take 30-50s (long-context tailoring, structured extraction). See
 * `PREMIUM_VENDOR_CALL_TIMEOUT_MS` in LlmProxyService for the premium value.
 */
export const DEFAULT_VENDOR_CALL_TIMEOUT_MS = 25_000;

/**
 * Hard ceiling on any per-call timeout override. A caller can opt a single long
 * call into a larger inner budget via `body._builderforce.vendorTimeoutMs`
 * (see `resolveVendorTimeoutOverride` in LlmProxyService) regardless of plan —
 * but never beyond this clamp. Pinned to the premium routing budget so a
 * non-premium tenant's one-off long call can reach the same 60s extended budget
 * the premium path already uses, without letting an arbitrary value hold a
 * Worker isolate (and its subrequest budget) open indefinitely.
 */
export const MAX_VENDOR_CALL_TIMEOUT_MS = 60_000;

/**
 * Wrap a vendor fetch in a per-call timeout. On timeout, abort the underlying
 * request AND throw a `VendorRetryableError` so the dispatcher advances. On
 * any other network error, surface as a retryable error too — dispatcher
 * already classifies these as cascade-eligible.
 *
 * Exported so the image-generation vendors (`../imageVendors/`) reuse the
 * same timeout + classification path instead of duplicating it. The vendor id
 * is typed as `string` because the chat-side `VendorId` enum doesn't include
 * image vendor ids (different registries); the value flows into
 * `VendorRetryableError.vendorId` (also `string`) without a cast.
 */
export async function fetchWithVendorTimeout(
  vendorId: string,
  model: string,
  endpoint: string,
  init: RequestInit,
  timeoutMsArg?: number,
  externalSignal?: AbortSignal,
  /** Route this call through an alternate origin instead of the Worker's own
   *  `fetch` — see {@link VendorEgress}. Every other behaviour (deadline, external
   *  abort, subrequest-cap sentinel, error classification) is identical, which is
   *  the point of putting the seam HERE: one choke point, no per-vendor variants. */
  egress?: VendorEgress,
  /** See {@link VendorCallParams.observeHeaders}. */
  observeHeaders?: (headers: Headers) => void,
): Promise<Response> {
  const timeoutMs = timeoutMsArg && timeoutMsArg > 0 ? timeoutMsArg : DEFAULT_VENDOR_CALL_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Fold the caller's cancellation into this fetch's controller so an external
  // abort (execution cancelled mid-run) stops the in-flight request — and is
  // distinguishable from the timeout below so the cascade stops instead of
  // failing over. Cheap no-op when no signal is passed (normal traffic).
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const response = await (egress
      ? egress(endpoint, init, controller.signal)
      : fetch(endpoint, { ...init, signal: controller.signal }));
    observeUpstream(observeHeaders, response);
    return response;
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new RequestAbortedError(vendorId, model);
    }
    if (controller.signal.aborted) {
      throw new VendorRetryableError(vendorId, model, 408, `vendor timed out after ${timeoutMs}ms`);
    }
    const msg = err instanceof Error ? err.message : String(err);
    // Cloudflare's per-invocation subrequest cap. Every later `fetch()` from
    // this isolate will throw the same thing, so trying the next vendor in
    // the cascade is guaranteed to burn budget on 0ms identical failures —
    // raise a sentinel error the dispatcher recognises and propagates
    // immediately. Caught BEFORE the generic `network:` wrap so the
    // dispatcher sees the typed error class, not a `VendorRetryableError`.
    if (isSubrequestCapMessage(msg)) {
      throw new WorkerSubrequestExhaustedError(vendorId, model, msg);
    }
    throw new VendorRetryableError(vendorId, model, 0, `network: ${msg}`);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

// ---------------------------------------------------------------------------
// Shared OpenAI-compatible request body builder
//
// Every OpenAI-shaped vendor (openrouter / nvidia / cerebras / googleai /
// cloudflare) was hand-rolling the SAME `{ model, messages, tools, tool_choice,
// max_tokens, temperature, top_p, ...extraBody }` body. This is the single source.
// Per-vendor quirks ride the small `opts` (Cerebras's `max_completion_tokens`,
// OpenRouter's prompt-cache message transform + schema sanitize) so the shape lives
// in ONE place. (Ollama is genuinely different — native `options`/NDJSON — and keeps
// its own builder.)
// ---------------------------------------------------------------------------

export interface OpenAIChatBodyOptions {
  /** Field name for the output-token cap. Cerebras prefers `max_completion_tokens`. */
  maxTokensField?: 'max_tokens' | 'max_completion_tokens';
  /** Transform the passthrough `extraBody` (e.g. strip JSON-Schema keywords a strict
   *  vendor validator rejects). */
  transformExtra?: (extraBody: Record<string, unknown> | undefined) => Record<string, unknown> | undefined;
  /** Opt out of prompt-cache breakpoint injection. Default OFF (caching ON for every
   *  call) — `applyPromptCaching` no-ops for non-caching-capable models, so it is safe
   *  everywhere and only marks the stable prefix on caching-capable (Anthropic-family)
   *  ids, where re-sending a large coding prefix every turn would otherwise pay full
   *  price instead of the ~0.1x cache-read rate. */
  noCache?: boolean;
  /** The provider chooses sampling per model: no `temperature` / `top_p` is sent. Kimi
   *  Code's K3 accepts only `temperature: 1` and 400s every other value. */
  providerSampling?: boolean;
}

export function buildOpenAIChatBody(params: VendorCallParams, opts?: OpenAIChatBodyOptions): Record<string, unknown> {
  const { model, messages, tools, toolChoice, maxTokens, temperature, topP, extraBody } = params;
  const mtField = opts?.maxTokensField ?? 'max_tokens';
  // Cache the stable prefix on EVERY call by default (no-op for non-caching models).
  // Strict vendors (Gemini and anything else the catalog marks as a limited
  // decoder) reject histories every other vendor accepts — a non-user-leading
  // transcript, an empty tool-call `arguments`, consecutive same-role turns — with a
  // bare `INVALID_ARGUMENT` that names no field. Reshaping happens HERE because this
  // is the one seam every OpenAI-shaped vendor builds its body through, and because
  // it is PER CANDIDATE: the same conversation must be sent verbatim to a permissive
  // vendor and reshaped only for the strict one it might fail over to. Returns the
  // same array by reference when nothing needed fixing.
  const shaped = needsMessageShapeSanitizing(model)
    ? sanitizeMessageShape(messages as unknown as ChatMessageLike[]) as unknown as typeof messages
    : messages;
  const msgs = opts?.noCache ? shaped : applyPromptCaching(shaped, model, params.cacheTtl);
  const extra = opts?.transformExtra ? opts.transformExtra(extraBody) : extraBody;
  return {
    model,
    messages: msgs,
    ...(tools ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    ...(maxTokens != null ? { [mtField]: maxTokens } : {}),
    ...(temperature != null && !opts?.providerSampling ? { temperature } : {}),
    ...(topP != null && !opts?.providerSampling ? { top_p: topP } : {}),
    ...extra,
    // After extra: a vendor transform must not drop the cache key, and must not
    // be able to clobber the caller's key with a different one.
    ...(typeof extraBody?.prompt_cache_key === 'string' && extraBody.prompt_cache_key
      ? { prompt_cache_key: extraBody.prompt_cache_key }
      : {}),
  };
}

/**
 * Forward the three optional per-call passthrough fields (`title`, `timeoutMs`,
 * `signal`) as a spreadable object, omitting each when unset. Every OpenAI-shaped
 * vendor module (openaiCompatible factory, googleai, cloudflare, openrouter,
 * ollama) hand-rolled this identical triple-spread; this is the single source so
 * a new passthrough field is added in ONE place.
 */
export function forwardCallOpts(params: VendorCallParams): {
  title?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  egress?: VendorEgress;
  observeHeaders?: (headers: Headers) => void;
} {
  return {
    ...(params.title ? { title: params.title } : {}),
    ...(params.timeoutMs ? { timeoutMs: params.timeoutMs } : {}),
    ...(params.signal ? { signal: params.signal } : {}),
    ...(params.egress ? { egress: params.egress } : {}),
    ...(params.observeHeaders ? { observeHeaders: params.observeHeaders } : {}),
  };
}

// ---------------------------------------------------------------------------
// Shared HTTP transport for non-streaming requests
//
// `executeVendorPost` is the ONE POST-JSON-with-Bearer transport every
// non-streaming surface rides: it does the fetch (with the per-vendor timeout +
// abort classification), the optional 200-with-embedded-`{error}` guard, and the
// CASCADE / AUTH / fatal status ladder. Each surface passes its own
// `parseResponse`, its `logPrefix` + auth failover noun, an optional
// `onEmbeddedError` (chat/embeddings check the embedded body; image does not),
// and an `onFatal` (chat → `throwClassified4xx`; image/embeddings →
// `VendorFatalError`). This preserves each surface's EXACT error classes and log
// prefixes while collapsing three near-identical transports into one.
// ---------------------------------------------------------------------------

export async function executeVendorPost<T>(args: {
  vendorId: string;
  endpoint: string;
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Alternate origin for this call — see {@link VendorEgress}. */
  egress?: VendorEgress;
  /** See {@link VendorCallParams.observeHeaders}. */
  observeHeaders?: (headers: Headers) => void;
  /** HTTP method. `GET` sends no body (the request is fully described by the
   *  endpoint URL — e.g. Pollinations' prompt-in-path image API). Default `POST`. */
  method?: 'POST' | 'GET';
  /** `Authorization` header value. Default `Bearer <apiKey>`; `null` omits the
   *  header for vendors that authenticate another way (Google's `x-goog-api-key`,
   *  passed through `headers`). */
  authorization?: string | null;
  /** Reads a 2xx body into the value `parseResponse` receives. Default
   *  `resp.json()`; the image surface overrides it for vendors that answer with
   *  raw image bytes rather than JSON. */
  readOk?: (resp: Response) => Promise<unknown>;
  /** Console log prefix for the auth-failure line, e.g. `vendors` / `imageVendors`. */
  logPrefix: string;
  /** Noun in the "Failing over to next <noun>." auth message (`model` / `vendor`). */
  authFailoverNoun: string;
  parseResponse: (raw: unknown) => T;
  /** Called (throws) when a 200 OK carries an embedded `{ error }`. Omit to skip
   *  the embedded-error guard entirely (the image surface has none). */
  onEmbeddedError?: (vendorId: string, model: string, msg: string) => never;
  /** Called (throws) for a non-cascade, non-auth 4xx (400/422 etc.). */
  onFatal: (vendorId: string, model: string, status: number, errText: string) => never;
}): Promise<T> {
  const {
    vendorId, endpoint, apiKey, model, body, headers, timeoutMs, signal, egress, observeHeaders,
    logPrefix, authFailoverNoun, parseResponse, onEmbeddedError, onFatal,
  } = args;
  const method = args.method ?? 'POST';
  const authorization = args.authorization === undefined ? `Bearer ${apiKey}` : args.authorization;

  // Per-vendor timeout — see fetchWithVendorTimeout for rationale. Throws
  // VendorRetryableError on timeout/network, so there's no catch block here.
  const resp = await fetchWithVendorTimeout(vendorId, model, endpoint, {
    method,
    headers: {
      ...(authorization ? { Authorization: authorization } : {}),
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...(headers ?? {}),
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  }, timeoutMs, signal, egress, observeHeaders);

  if (resp.ok) {
    const raw = args.readOk ? await args.readOk(resp) : await resp.json();
    // Some providers (notably OpenRouter) return 200 with { error: ... } embedded.
    if (onEmbeddedError && raw && typeof raw === 'object' && 'error' in raw && (raw as Record<string, unknown>)['error'] != null) {
      const errObj = (raw as Record<string, unknown>)['error'];
      const msg = (errObj && typeof errObj === 'object' && 'message' in errObj
        ? String((errObj as Record<string, unknown>)['message'])
        : JSON.stringify(errObj)).slice(0, 240);
      onEmbeddedError(vendorId, model, msg);
    }
    return parseResponse(raw);
  }

  const errText = (await resp.text()).slice(0, 400);

  // Capture the redacted evidence ONCE and attach it to whichever error the ladder
  // below throws. Doing it here rather than at each `new` keeps the classification
  // rules readable and means `onFatal` (whose signature is shared with the image and
  // embedding surfaces) needs no extra parameter.
  return throwWithUpstreamDiagnostic(endpoint, resp, errText, () => {
    if (CASCADE_STATUSES.has(resp.status)) {
      throw new VendorRetryableError(vendorId, model, resp.status, errText.slice(0, 240));
    }

    // Some authenticated subscription APIs (notably Kimi Code) report an exhausted
    // billing-cycle allowance as HTTP 403. Capacity text wins over the generic auth
    // bucket: the key is valid and replacing it cannot help. Normalize it to the same
    // retryable/cooldown signal used by providers that return 400/429 for this condition.
    if (isCapacityLimitBody(errText)) {
      throw new VendorRetryableError(
        vendorId,
        model,
        429,
        `${CAPACITY_LIMIT_MARKER} (upstream ${resp.status}): ${errText.slice(0, 200)}`,
      );
    }

    if (AUTH_STATUSES.has(resp.status)) {
      console.error(
        `[${logPrefix}] ${vendorId}/${model} auth ${resp.status} — check ${vendorId.toUpperCase()}_API_KEY. Failing over to next ${authFailoverNoun}.`,
        errText.slice(0, 200),
      );
      throw new VendorRetryableError(vendorId, model, resp.status, `auth ${resp.status}: ${errText.slice(0, 200)}`);
    }

    return onFatal(vendorId, model, resp.status, errText);
  });
}

export async function executeChatCompletion(args: {
  vendorId: VendorId;
  endpoint: string;
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  title?: string;
  parseResponse?: ResponseParser;
  timeoutMs?: number;
  signal?: AbortSignal;
  egress?: VendorEgress;
  observeHeaders?: (headers: Headers) => void;
}): Promise<VendorCallResult> {
  const { vendorId, endpoint, apiKey, model, body, headers, title, timeoutMs, signal, egress, observeHeaders } = args;
  const parseResponse = args.parseResponse ?? parseOpenAIResponse;

  return executeVendorPost<VendorCallResult>({
    vendorId,
    endpoint,
    apiKey,
    model,
    body,
    // X-Title first so a caller-supplied `headers` entry still wins (spread last).
    headers: { 'X-Title': title ?? 'Builderforce.ai', ...(headers ?? {}) },
    ...(timeoutMs != null ? { timeoutMs } : {}),
    ...(signal ? { signal } : {}),
    ...(egress ? { egress } : {}),
    ...(observeHeaders ? { observeHeaders } : {}),
    logPrefix: 'vendors',
    authFailoverNoun: 'model',
    parseResponse: (raw): VendorCallResult => {
      const parsed = parseResponse(raw);
      return { raw, content: parsed.content, ...(parsed.usage ? { usage: parsed.usage } : {}) };
    },
    onEmbeddedError: (vId, m, msg): never => {
      // A schema-too-complex rejection from Gemini-family upstreams routinely
      // arrives HERE — a 200 OK with the real cause buried in an embedded error
      // body (the `code: 0` failovers hired.video's trace showed). Classify it
      // as `schema` so an all-schema cascade surfaces a terminal 4xx instead of
      // cascading as a generic embedded/network failure and collapsing into 429.
      if (isSchemaComplexityBody(msg)) {
        throw new VendorSchemaError(vId, m, 200, msg);
      }
      throw new VendorRetryableError(vId, m, 0, `embedded: ${msg}`);
    },
    // 400/422 → fatal, UNLESS the body is a capacity/billing limit (failover-able).
    onFatal: throwClassified4xx,
  });
}

// ---------------------------------------------------------------------------
// Shared HTTP transport for streaming (SSE) requests
//
// Validates the first SSE chunk for embedded { "error": ... } payloads, which
// some vendors (OpenRouter especially) emit as a 200-OK with an error in the
// first data line. If detected, both peeked + pass-through legs are cancelled
// and a VendorRetryableError is thrown so the orchestrator can cascade.
// ---------------------------------------------------------------------------

export async function executeChatCompletionStream(args: {
  vendorId: VendorId;
  endpoint: string;
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  title?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  egress?: VendorEgress;
  observeHeaders?: (headers: Headers) => void;
}): Promise<VendorStreamResult> {
  const { vendorId, endpoint, apiKey, model, body, headers, title, timeoutMs, signal, egress, observeHeaders } = args;

  const resp = await fetchWithVendorTimeout(vendorId, model, endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': title ?? 'Builderforce.ai',
      ...(headers ?? {}),
    },
    body: JSON.stringify({ ...body, stream: true }),
  }, timeoutMs, signal, egress, observeHeaders);

  if (!resp.ok) {
    const errText = (await resp.text()).slice(0, 400);
    // Same single-capture / attach-on-the-way-out shape as `executeVendorPost`, so a
    // streamed failure carries the identical evidence as a non-streamed one.
    throwWithUpstreamDiagnostic(endpoint, resp, errText, () => {
      if (CASCADE_STATUSES.has(resp.status)) {
        throw new VendorRetryableError(vendorId, model, resp.status, errText.slice(0, 240));
      }
      if (isCapacityLimitBody(errText)) {
        throw new VendorRetryableError(
          vendorId,
          model,
          429,
          `${CAPACITY_LIMIT_MARKER} (upstream ${resp.status}): ${errText.slice(0, 200)}`,
        );
      }
      if (AUTH_STATUSES.has(resp.status)) {
        console.error(
          `[vendors] ${vendorId}/${model} stream auth ${resp.status} — check ${vendorId.toUpperCase()}_API_KEY.`,
          errText.slice(0, 200),
        );
        throw new VendorRetryableError(vendorId, model, resp.status, `auth ${resp.status}`);
      }
      // 400/422 → fatal, UNLESS the body is a capacity/billing limit (failover-able).
      return throwClassified4xx(vendorId, model, resp.status, errText);
    });
  }

  if (!resp.body) {
    throw new VendorRetryableError(vendorId, model, 0, 'empty stream body');
  }

  // Tee — one leg to peek for embedded error, one to pass through to the caller.
  const [peek, pass] = resp.body.tee();
  const reader = peek.getReader();
  const { value: firstChunk } = await reader.read();
  reader.cancel().catch((error) => { /* ignore */ 
    reportCaughtError(error, { source: "application/llm/vendors/types.ts", operation: "executeChatCompletionStream" });
  });
  const firstText = firstChunk ? new TextDecoder().decode(firstChunk) : '';

  if (isChunkError(firstText)) {
    await pass.cancel().catch((error) => { /* ignore */ 
      reportCaughtError(error, { source: "application/llm/vendors/types.ts", operation: "executeChatCompletionStream" });
    });
    // Schema-too-complex can also surface as a first-chunk embedded error on the
    // streaming surface — classify it the same way so the cascade tags it
    // `schema` (terminal-eligible) rather than a generic embedded failure.
    if (isSchemaComplexityBody(firstText)) {
      throw new VendorSchemaError(vendorId, model, 200, firstText.slice(0, 200));
    }
    throw new VendorRetryableError(vendorId, model, 0, `embedded chunk error: ${firstText.slice(0, 200)}`);
  }

  return {
    response: new Response(pass, {
      status: resp.status,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Transfer-Encoding': 'chunked',
      },
    }),
  };
}

/** Detect a provider error embedded in the first SSE chunk. Uses the shared
 *  SSE frame parser, so a spaceless `data:{…}` frame parses too — the old
 *  hand-rolled `slice(6)` here silently chopped a character off such a frame and
 *  mis-fired the fallback. */
function isChunkError(text: string): boolean {
  if (!text.includes('"error"')) return false;
  const parser = createSseFrameParser();
  const [frame] = [...parser.push(text), ...parser.end()];
  if (!frame) return true; // mentions "error" without a data line — be safe
  const parsed = parseSseFrameJson(frame);
  if (parsed === undefined || typeof parsed !== 'object' || parsed === null) {
    return true; // unparseable / [DONE] but mentions "error" — treat as error
  }
  return 'error' in parsed && (parsed as Record<string, unknown>)['error'] != null;
}
