/**
 * Request shaping for the vendor layer — tool-name sanitizing, param lifting, reasoning
 * intent, timeout precedence. Carved out of `proxyDispatcher`: one chat body in, the
 * `VendorCallParams` + vendor env + Retry-After capture out.
 */
import type { VendorEnv, VendorId } from './vendors';
import { stripStandardFields } from './poolRouting';
import { sanitizeRequestToolCalls } from './toolNameSanitizer';
import { parseRetryAfter } from './byoCooldown';
import { resolveDispatchReasoningIntent } from './dispatchReasoningIntent';
import { reasoningReplayStore } from '../../infrastructure/cache/reasoningReplayStore';
import { resolveCacheTtl, resolveVendorTimeoutOverride } from './modelPool';
import { evermindToolChoiceMinMargin } from './evermindToolCall';
import type { ChatCompletionRequest } from './proxyTypes';
import type { ProxyConfig } from './proxyConfig';
import type { ProxyFunding } from './proxyFunding';
import { createHeadroomObserver } from './providerHeadroom';
import type { DispatchAttemptEffects } from './dispatchAttemptEffects';
import { ownModelRefScopeFor } from '../../infrastructure/modelArtifacts/ownModelRefScopeBinding';

/** Per-dispatch overrides — the backstop's credited env + budget, a caller's abort
 *  signal, and the last-chance probe's cooldown bypass. */
export interface DispatchOverrides {
  vendorEnv?: VendorEnv;
  timeoutMs?: number;
  signal?: AbortSignal;
  ignoreCooldown?: boolean;
  /** Raise the reasoning intent one level (cost PRD D4) — the D1 verifier cascade's
   *  retry after a weak answer. Inert when the dispatch carries no intent. */
  escalateReasoning?: boolean;
}

export async function buildDispatchCallParams(
  cfg: ProxyConfig,
  funding: ProxyFunding,
  effects: DispatchAttemptEffects,
  body: ChatCompletionRequest,
  overrides?: DispatchOverrides,
) {
  // Sanitize tool names (`governance.snapshot` → `governance__DOT__snapshot`)
  // AND tool-call ids (foreign ids with `:` `/` `.` → `^[a-zA-Z0-9_-]+$`)
  // before the body reaches a vendor — Anthropic / some Cerebras configs
  // reject both. Walks `tools`, `tool_choice`, message `tool_calls` (name+id),
  // and tool-message `name`/`tool_call_id`. Names are restored in dispatchJson
  // before returning to the caller; ids are opaque and are not restored.
  const sanitizedBody = sanitizeRequestToolCalls(body as unknown as Record<string, unknown>) as unknown as ChatCompletionRequest;
  const messages = sanitizedBody.messages as unknown as Array<Record<string, unknown>>;
  const extraBody = stripStandardFields(sanitizedBody);
  // Lift tools / tool_choice onto VendorCallParams. OpenAI-shaped vendors also see
  // them via extraBody; Responses vendors (xai-oauth, openai-codex) read
  // params.tools / params.toolChoice only — without this lift a forced
  // `tool_choice: 'required'` from stall recovery never reaches Grok.
  const liftedTools = Array.isArray((sanitizedBody as { tools?: unknown }).tools)
    ? (sanitizedBody as unknown as { tools: unknown[] }).tools
    : undefined;
  const liftedToolChoice = (sanitizedBody as { tool_choice?: unknown }).tool_choice;
  // ── Client reasoning intent ─────────────────────────────────────────────
  // The optional vendor-neutral `reasoning: { level }` (VS Code "Thinking" toggle) is
  // validated into an `AgentExecParams` lever here and threaded to the vendor
  // dispatcher AS INTENT — deliberately NOT resolved to a vendor param at this seam.
  // A dispatch carries a candidate CHAIN that the dispatcher walks internally on
  // failover, so a param computed once here would ride onto whichever model the
  // cascade lands on; `dispatchInternal` instead derives it PER CANDIDATE through the
  // single `reasoningParamsForModel` mapping, so an `auto`/mixed-family chain gets the
  // right param on the Anthropic/OpenAI hops and nothing at all on a
  // Cloudflare/deepseek/qwen coder.
  // `isFirstTurn`: a request with no assistant turn yet is definitionally a planning
  // turn (a tool-result continuation always carries one), which is what makes Anthropic
  // extended thinking safe alongside tools — same rule the cloud loop uses.
  // With cost lever `d4_role_reasoning` on, a call that names no level takes its
  // ROLE's default effort (`roleReasoning.ts`) — explicit always wins.
  // The lever buckets on the tenant the proxy was built for; a tenant-less proxy
  // (internal utilities) gets it only at a 100% rollout.
  const reasoningIntent = await resolveDispatchReasoningIntent(cfg.env, {
    reasoning: (sanitizedBody as Record<string, unknown>).reasoning,
    role: (sanitizedBody as { role?: unknown }).role,
    isFirstTurn: !messages.some((m) => m.role === 'assistant'),
    tenantId: cfg.tenantId,
    ...(overrides?.escalateReasoning ? { escalate: true } : {}),
  });
  // Timeout precedence: an explicit dispatch override (e.g. the paid backstop
  // forcing the premium budget) wins; otherwise a per-request caller override
  // (`_builderforce.vendorTimeoutMs`, clamped) lets even a free-plan one-off
  // long call escape the short plan default; otherwise the proxy's configured
  // plan default. Reuses the existing `overrides.timeoutMs` plumbing — no
  // parallel path.
  const effectiveTimeoutMs =
    overrides?.timeoutMs
    ?? resolveVendorTimeoutOverride(sanitizedBody as unknown as Record<string, unknown>)
    ?? cfg.vendorCallTimeoutMs;
  const vendorEnv = overrides?.vendorEnv ?? funding.vendorEnv();
  const cacheTtl = resolveCacheTtl(sanitizedBody as unknown as Record<string, unknown>);
  const observeHeadroom = createHeadroomObserver(cfg.env, cfg.tenantId, (model) => funding.isOwnerServedModel(model));
  // Retry-After capture for the TENANT-scoped BYO cooldown: the provider's own
  // backoff hint (`Retry-After` / `x-ratelimit-reset*`) observed on this dispatch's
  // upstream responses, keyed by the candidate that drew them. Only owner-served
  // models are recorded — the shared store keeps its own class-based TTLs.
  const retryAfterByModel = new Map<string, number>();
  const observeUpstreamHeaders = (model: string, vendor: VendorId, headers: Headers): void => {
    observeHeadroom(model, vendor, headers);
    if (!funding.isOwnerServedModel(model)) return;
    const secs = parseRetryAfter(headers);
    if (secs != null) retryAfterByModel.set(model, secs);
  };
  const callParams = {
    messages,
    ...(liftedTools ? { tools: liftedTools } : {}),
    ...(liftedToolChoice !== undefined ? { toolChoice: liftedToolChoice } : {}),
    ...(sanitizedBody.max_tokens  != null ? { maxTokens:   sanitizedBody.max_tokens  } : {}),
    ...(sanitizedBody.temperature != null ? { temperature: sanitizedBody.temperature } : {}),
    ...(sanitizedBody.top_p       != null ? { topP:        sanitizedBody.top_p       } : {}),
    ...(Object.keys(extraBody).length > 0 ? { extraBody } : {}),
    ...(reasoningIntent ? { reasoningIntent } : {}),
    ...(cacheTtl ? { cacheTtl } : {}),
    title: cfg.productName,
    ...(effectiveTimeoutMs ? { timeoutMs: effectiveTimeoutMs } : {}),
    ...(overrides?.signal ? { signal: overrides.signal } : {}),
    // Thread the R2 artifact store so the `evermind` vendor can load a
    // published model. Harmless for every other (HTTP) vendor — they ignore it.
    // With it, the caller's tenant scope: the vendor loads only a prefix this tenant owns
    // (a tenant-less proxy owns none) and records the cloud serve span.
    ...(cfg.env.UPLOADS ? { uploads: cfg.env.UPLOADS, ownModelScope: ownModelRefScopeFor(cfg.env, cfg.tenantId) } : {}),
    // Grok's encrypted reasoning between the turns of a tool loop, kept in the platform
    // cache (`vendors/reasoningReplay.ts`). Only the xai-oauth vendor reads it.
    ...(cfg.env.AUTH_CACHE_KV ? { reasoningReplay: reasoningReplayStore(cfg.env) } : {}),
    toolChoiceMinMargin: evermindToolChoiceMinMargin(cfg.env),
    // Local egress for the one class of vendor whose upstream refuses OUR machine
    // rather than our key (Kimi Code). `dispatchInternal` hands it only to a module
    // that declares `requiresLocalEgress`, so this is inert for every other vendor.
    ...(cfg.hostEgress ? { egress: cfg.hostEgress } : {}),
    // Mid-cascade cooldown re-check, decided ONCE per dispatch (its memo is
    // per-dispatch anyway). A last-chance probe omits it: the caller has already
    // established that every candidate is cooled and is deliberately trying anyway,
    // so re-filtering the probe by the very state it exists to override would skip
    // every hop after the first and hand the caller back the same dead end.
    ...(overrides?.ignoreCooldown ? {} : { isCooled: effects.midCascadeCooldownCheck() }),
    // How much of each connected account is left, from the provider's own headers — a
    // nearly-spent account stops leading the next request (`providerHeadroom.ts`).
    onUpstreamHeaders: observeUpstreamHeaders,
    // A connected vendor is ONE account and seeds several models (both flagships or the
    // tenant's selection): once it refuses at the account level this turn (401/402, a 429
    // on a subscription's shared quota, or a timeout/5xx streak — a 403, and a 429 on an
    // API key's per-model limits, are model-level), its remaining models are skipped
    // instead of each failing in turn. An OpenRouter connection is never a connected VENDOR — each
    // registration carries its own key — so it is not scoped.
    isAccountScoped: (vendor: VendorId) => funding.isOwnerServedVendor(vendor),
    sharesAccountQuota: (vendor: VendorId) => funding.sharesAccountQuota(vendor),
  };

  return { sanitizedBody, callParams, vendorEnv, retryAfterByModel };
}
