/**
 * The vendor CALL contract — what a dispatch hands a vendor module and what comes back —
 * plus the usage normalisation and response parsers every vendor shares.
 */

import { readUsageFields } from '@seanhogg/builderforce-memory/wire';
import type { AgentExecParams } from '@builderforce/agent-tools';
import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import type { ReasoningParamOpts } from '../../reasoningCapability';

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
  uploads?: import('../../evermindRuntime').ArtifactStore;
  /** The caller tenant's own-model check and cloud serve span, threaded with `uploads` for the
   *  `evermind` vendor: it loads a prefix only when this scope says the caller's tenant owns it
   *  (`modelArtifacts/ownModelRefScope.ts`). Dispatch always attaches one where it attaches
   *  `uploads`; every HTTP vendor ignores it. */
  ownModelScope?: import('../../../modelArtifacts/ownModelRefScope').OwnModelRefScope;
  /** Where the `xai-oauth` vendor keeps Grok's encrypted reasoning between the turns of
   *  a tool loop (`reasoningReplay.ts`). Every other vendor ignores it; absent when the
   *  platform cache is unbound, which only loses that continuity. */
  reasoningReplay?: import('../reasoningReplay').ReasoningReplayStore;
  /** The tool-choice confidence bar in force for this request, already resolved from
   *  the environment by dispatch. Threaded rather than read here because vendors are
   *  deliberately env-free — the same reason `uploads` is passed in. Absent ⇒ the
   *  vendor's shipped default. */
  toolChoiceMinMargin?: number;
  /** Perform this vendor's HTTP call from somewhere OTHER than the Worker — see
   *  {@link VendorEgress}. Only ever attached to vendors that declare
   *  `VendorModule.requiresLocalEgress`; every other vendor calls `fetch`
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
    reportCaughtError(error, { source: 'application/llm/vendors/types/call.ts', operation: 'observeUpstream' });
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
 * `fetchWithVendorTimeout` without the surrounding status ladder, timeout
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

export type ResponseParser = (raw: unknown) => {
  content: string;
  usage?: VendorUsage;
};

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

// Default response parser (OpenAI chat-completions shape)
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
