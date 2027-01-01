/**
 * The gateway's completion-proxy composition — which proxy serves a
 * `/v1/chat/completions` or `/v1/messages` turn, and whether the tenant can fund
 * one at all without the operator's pool key.
 *
 * Carved out of `presentation/routes/llmRoutes.ts`: these are routing rules, not
 * HTTP concerns, and both completion surfaces share them.
 */
import { creditRoutingFlags, unfundedCreditPolicy } from '../credits/creditPolicy';
import type { Env } from '../../env';
import {
  llmProxyForPlan,
  CODING_BACKSTOP_MODELS,
  type ChatCompletionRequest,
  type ByoDiagnostics,
} from './LlmProxyService';
import type { VendorEgress } from './vendors';
import type { ByoRoutingOptions } from './tenantProxy';
import type { TenantVendorKeys } from './tenantProviderKeyService';
import type { TenantAccess } from './gatewayAccess';
import { tenantSeedRouting } from '../../infrastructure/modelArtifacts/tenantRoutingBinding';

/** A completion whose body carries `tools` IS an agentic tool-loop (the VS Code
 *  Brain chat, on-prem hosts, any tool-calling SDK caller) — as opposed to a plain
 *  chat completion. This is the discriminator for the coding capability floor. */
export function isAgenticToolTurn(body: { tools?: unknown }): boolean {
  const tools = (body as { tools?: unknown[] }).tools;
  return Array.isArray(tools) && tools.length > 0;
}

/**
 * Can this tenant fund a completion WITHOUT the operator's pool key?
 *
 * The pre-flight "LLM proxy not configured" 503 asks whether the request can be served
 * at all — not whether WE can serve it. A tenant on their own credential does not touch
 * our pool, so turning them away for a missing `OPENROUTER_API_KEY` refuses a request
 * that would have succeeded, and blames our configuration for it.
 *
 * OpenRouter CONNECTIONS were already exempt; every DIRECT provider (a connected Kimi
 * Code / OpenAI / Meta / Moonshot / xAI key, or a Claude / Codex / SuperGrok
 * subscription) is the same case and was simply missed — which is how a tenant whose
 * only connected account is Kimi could be told the proxy is unconfigured while holding
 * a perfectly good key.
 *
 * Deliberately a capability check, not a routing decision: `byoRequired` + the strict
 * pin still decide WHICH account serves the turn, and a cascade that cannot reach the
 * pinned vendor still fails with its own real reason instead of this blanket 503.
 */
export function tenantCanSelfFund(creds: {
  vendorKeys?: TenantVendorKeys | null;
  anthropicOAuthToken?: string | null;
  openaiCodexAuth?: unknown;
  xaiOAuthToken?: string | null;
  openRouterConnections?: readonly { hasKey: boolean }[];
}): boolean {
  return Object.values(creds.vendorKeys ?? {}).some(Boolean)
    || creds.anthropicOAuthToken != null
    || creds.openaiCodexAuth != null
    || creds.xaiOAuthToken != null
    || (creds.openRouterConnections?.some((connection) => connection.hasKey) ?? false);
}

/** The operator's OpenRouter pool key for the plan tier: the Pro key (falling back to the shared one) or the shared one. */
export function openRouterPoolKey(env: Pick<Env, 'OPENROUTER_API_KEY' | 'OPENROUTER_API_KEY_PRO'>, isPro: boolean): string | undefined {
  return isPro ? env.OPENROUTER_API_KEY_PRO ?? env.OPENROUTER_API_KEY : env.OPENROUTER_API_KEY;
}

/**
 * The ONE "is the gateway configured to serve this request" gate: the operator's pool key for the
 * tier is set, OR the tenant can fund the call themselves ({@link tenantCanSelfFund}). A false
 * answer is the pre-flight "LLM proxy not configured" 503.
 */
export function proxyCanServe(
  env: Pick<Env, 'OPENROUTER_API_KEY' | 'OPENROUTER_API_KEY_PRO'>,
  isPro: boolean,
  creds: Parameters<typeof tenantCanSelfFund>[0],
): boolean {
  return Boolean(openRouterPoolKey(env, isPro)) || tenantCanSelfFund(creds);
}

/** The body's `routingMode` when it is a mode the gateway accepts (`auto` | `byo_pool`), else undefined. */
export function requestedRoutingMode(value: unknown): 'auto' | 'byo_pool' | undefined {
  return value === 'auto' || value === 'byo_pool' ? value : undefined;
}

/** The per-request credentials + routing options {@link proxyForCompletion} layers on. */
interface CompletionProxyOptions {
  /** `CreditPolicy.disablePaidOverflow`: the funded paid backstop is closed (always on Free). */
  disablePaidOverflow: boolean;
  /** `CreditPolicy.autoOnly`: route to the free vendor tiers only (Auto). */
  autoOnly?: boolean;
  anthropicOAuthToken?: string | null;
  openaiCodexAuth?: { accessToken: string; accountId: string } | null;
  xaiOAuthToken?: string | null;
  tenantVendorKeys?: TenantVendorKeys | null;
  hostEgress?: VendorEgress | null;
  byoRouting?: ByoRoutingOptions;
  byoRequired?: boolean;
  allowGatewayAuto?: boolean;
  freeFirst?: boolean;
  byoDiagnostics?: ByoDiagnostics;
}

/** Operator-only Auto, isolated from tenant providers, custom seeds and premium fallbacks. */
export function freeCompletionProxy(env: Env, body: ChatCompletionRequest) {
  return llmProxyForPlan(env, 'free', false, {
    ...creditRoutingFlags(unfundedCreditPolicy()),
    operatorFreeOnly: true,
    codingOnly: isAgenticToolTurn(body as { tools?: unknown }),
  });
}

/**
 * Build the gateway completion proxy, applying the agentic capability floor when
 * the turn carries tools. `codingOnly` keeps the failover cascade inside the
 * curated coder pool and `CODING_BACKSTOP_MODELS` floors an exhausted cascade onto
 * a PAID coder — never the general `gemini-flash-lite` guaranteed backstop, which
 * "loops on search and ships no edits" for tool loops. That is the same
 * "free coders first → funded paid floor" ladder the cloud coding agent uses, so
 * an auto-select agentic turn (e.g. the Brain chat) never degrades onto a lite
 * non-coder that narrates edits it never makes. `disablePaidOverflow` still caps
 * paid spend. A plain (non-tool) chat completion keeps the plan-aware general pool
 * (cost over capability) unchanged. Shared by /v1/chat/completions and the
 * /v1/messages our-models branch so both honour the identical ladder.
 */
export function proxyForCompletion(
  env: Env,
  access: Pick<TenantAccess, 'tenantId' | 'effectivePlan' | 'premiumOverride'>,
  body: ChatCompletionRequest,
  opts: CompletionProxyOptions,
): ReturnType<typeof llmProxyForPlan> {
  return llmProxyForPlan(env, access.effectivePlan, access.premiumOverride, {
    tenantId: access.tenantId,
    disablePaidOverflow: opts.disablePaidOverflow,
    ...(opts.autoOnly ? { autoOnly: true } : {}),
    ...(opts.hostEgress ? { hostEgress: opts.hostEgress } : {}),
    ...(isAgenticToolTurn(body as { tools?: unknown }) ? { codingOnly: true, backstopModels: CODING_BACKSTOP_MODELS } : {}),
    ...(opts.anthropicOAuthToken ? { anthropicOAuthToken: opts.anthropicOAuthToken } : {}),
    ...(opts.openaiCodexAuth ? { openaiCodexAuth: opts.openaiCodexAuth } : {}),
    ...(opts.xaiOAuthToken ? { xaiOAuthToken: opts.xaiOAuthToken } : {}),
    ...(opts.tenantVendorKeys ? { tenantVendorKeys: opts.tenantVendorKeys } : {}),
    // The routing ORDER (precedence, known-broken accounts, OpenRouter connections, each
    // provider's selected models) — one derivation shared with every tenant proxy.
    ...(opts.byoRouting ?? {}),
    ...(opts.byoRequired ? { byoRequired: true } : {}),
    ...(opts.allowGatewayAuto ? { allowGatewayAuto: true } : {}),
    ...(opts.freeFirst ? { freeFirst: true } : {}),
    // Diagnostics only — so a fail-closed BYO 503 names the connected providers and
    // why each was unusable, matching `x-builderforce-byo-unresolved`.
    ...(opts.byoDiagnostics ? { byoDiagnostics: opts.byoDiagnostics } : {}),
    // The tenant's own promoted, role-opted models join the seed for the call's role, and
    // the decision is recorded as an `own_model.route` span — read lazily (`tenantSeedRows.ts`).
    tenantRouting: tenantSeedRouting(env, access.tenantId),
  });
}
