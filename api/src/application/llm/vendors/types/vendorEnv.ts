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
  /** BYO-only: a tenant's own Synapse engine (`bfi serve`), the same three-field sentinel as
   *  `FREETOKEN_CONFIG` (`bfiServe.ts`). Populated only from the tenant's stored `bfi-serve`
   *  provider row; there is no operator-level equivalent. */
  BFI_SERVE_CONFIG?: string | null;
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
