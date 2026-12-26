/**
 * The response half of `POST /v1/chat/completions` — the `x-builderforce-*` headers
 * every reply carries, the trace id stamped into an error envelope, and the
 * non-streaming `_builderforce` envelope.
 */
import type { Context } from 'hono';
import type { Env, HonoEnv } from '../../../env';
import { modelPoolForPlan, type llmProxyForPlan } from '../../../application/llm/LlmProxyService';
import type { PlanTier, UsageSurface } from '@builderforce/spend-contract';
import { EMPTY_USAGE } from '../../../application/llm/proxyTypes';
import { settledCreditsOf, type UsageCreditRoute } from '../../../application/credits/usageCreditDebit';
import { classifyReplyAccount } from '../../../application/llm/replyProvenance';
import {
  formatByoUnresolvedHeader,
  type LlmProvider,
  type TenantLlmCredentials,
} from '../../../application/llm/tenantProviderKeyService';
import { isAgenticToolTurn } from '../../../application/llm/gatewayCompletionProxy';
import { cappedByoProviders, providersConnectedElsewhereCached } from '../../../application/llm/gatewayChatSupport';
import type { TokenCapUsage } from './gatewayGuards';
import type { TenantAccess } from './access';

/** What one `complete()` call on the gateway proxy resolves to. */
type CompletionResult = Awaited<ReturnType<ReturnType<typeof llmProxyForPlan>['complete']>>;

/** The header that carries a non-streaming answer's `creditsCharged`. */
export const CREDITS_CHARGED_HEADER = 'x-builderforce-credits-charged';

/**
 * The credits a NON-STREAMING answer settles for (`creditsCharged`): the SAME pure rule the
 * usage-row debit applies (`settledCreditsOf`), read from the call's own usage. An answer that
 * is not a success, or was never dispatched, charges 0. A stream has no total until it ends,
 * so a streamed answer carries no `creditsCharged`.
 */
export async function creditsChargedOfResult(
  env: Env,
  input: {
    plan: string;
    result: Pick<CompletionResult, 'resolvedModel' | 'usage' | 'byoFunded' | 'response'>;
    surface: UsageSurface;
    route: UsageCreditRoute;
    dispatched: boolean;
  },
): Promise<number> {
  if (!input.dispatched || !input.result.response.ok) return 0;
  return settledCreditsOf(env, {
    plan: input.plan as PlanTier,
    model: input.result.resolvedModel,
    usage: input.result.usage ?? EMPTY_USAGE,
    byoFunded: input.result.byoFunded ?? false,
    surface: input.surface,
    route: input.route,
  });
}

/** Everything the response headers are derived from. */
interface CompletionHeaderInput {
  access: TenantAccess;
  result: CompletionResult;
  traceId: string;
  llmProduct: string;
  byoVendors: ReadonlySet<string>;
  tenantCreds: TenantLlmCredentials;
  body: { tools?: unknown };
  caps: TokenCapUsage;
}

/** The `x-builderforce-*` headers for a gateway chat completion (streamed or not). */
export async function buildCompletionHeaders(c: Context<HonoEnv>, input: CompletionHeaderInput): Promise<Headers> {
  const { access, result, traceId, llmProduct, byoVendors, tenantCreds, caps } = input;
  const { usageToday, planDailyLimit } = caps;
  // Clone upstream headers we care about
  const upstreamHeaders = new Headers();
  const contentType = result.response.headers.get('content-type');
  if (contentType) upstreamHeaders.set('content-type', contentType);
  upstreamHeaders.set('x-builderforce-model', result.resolvedModel);
  upstreamHeaders.set('x-builderforce-trace-id', traceId);
  upstreamHeaders.set('x-builderforce-vendor', result.resolvedVendor);
  // Which account served this turn (own / shared / shared_byo_unused) — the Brain
  // provenance chip reads this so a SUCCESSFUL turn shows whether the tenant's own
  // connected frontier account ran it, or the shared pool did despite one existing.
  upstreamHeaders.set('x-builderforce-account', classifyReplyAccount(result.byoFunded ?? false, byoVendors.size > 0));
  // A provider the tenant CONNECTED but that couldn't be resolved this call (revoked/
  // expired subscription, an undecryptable key) leaves `byoVendors` empty — the turn
  // degrades to the shared pool looking exactly like "nothing connected". Surface each
  // unresolved provider WITH its reason (`anthropic:revoked`) so the client/triage can
  // say precisely why + what to do, instead of a silent weak-coder run.
  // ALSO cover the tenant-mismatch case: if NOTHING is connected in THIS tenant on an
  // agentic (Brain) turn, check whether the same user connected a frontier provider in
  // ANOTHER workspace (reason `other-workspace`) — cached per user (~1 query per 5 min,
  // never on the common connected path) so it's not a per-request cost.
  let otherWorkspace: LlmProvider[] = [];
  if (byoVendors.size === 0 && tenantCreds.configuredProviders.length === 0 && isAgenticToolTurn(input.body) && access.userId) {
    otherWorkspace = await providersConnectedElsewhereCached(c.env as Env, access.userId, access.tenantId);
  }
  const byoUnresolvedHeader = formatByoUnresolvedHeader(tenantCreds, otherWorkspace, result.byoFunded === true);
  if (byoUnresolvedHeader) upstreamHeaders.set('x-builderforce-byo-unresolved', byoUnresolvedHeader);

  // BYO providers that hit a usage/capacity cap this request (see cappedByoProviders).
  const providerCapHeader = cappedByoProviders(result.attempts, byoVendors);
  if (providerCapHeader) upstreamHeaders.set('x-builderforce-provider-cap', providerCapHeader);
  upstreamHeaders.set('x-builderforce-retries', String(result.retries));
  upstreamHeaders.set('x-builderforce-product', llmProduct);
  upstreamHeaders.set('x-builderforce-effective-plan', access.effectivePlan);
  if (access.premiumOverride) upstreamHeaders.set('x-builderforce-premium', 'true');
  // Token-limit headers — let callers pre-emptively throttle before they hit
  // the 402 daily_token_limit_reached gate.
  if (planDailyLimit > 0) {
    upstreamHeaders.set('x-builderforce-daily-tokens-used', String(usageToday));
    upstreamHeaders.set('x-builderforce-daily-tokens-limit', String(planDailyLimit));
    upstreamHeaders.set('x-builderforce-daily-tokens-remaining', String(Math.max(planDailyLimit - usageToday, 0)));
  }
  return upstreamHeaders;
}

/**
 * Surface the trace id inside the error envelope too, so a consumer hitting a failure
 * can quote `error.details.correlationId` straight back for a superadmin lookup. Full
 * diagnostics stay builder-side. Mutates `upstream`; returns the error message for the
 * trace row (null on success).
 *
 * `error` is an object for vendor envelopes but a STRING for our own strict-pin
 * envelope (`model_unavailable`), whose details sit at the top level — assigning onto
 * the string threw and turned every intended 503 into a 500.
 */
export function stampTraceIdOnError(upstream: Record<string, unknown>, traceId: string): string | null {
  const rawErr = (upstream as { error?: unknown }).error;
  const upstreamErr = rawErr && typeof rawErr === 'object'
    ? rawErr as { message?: unknown; details?: Record<string, unknown> }
    : null;
  const traceErrorMessage = upstreamErr ? String(upstreamErr.message ?? '') : typeof rawErr === 'string' ? rawErr : null;
  if (upstreamErr) {
    upstreamErr.details = { ...(upstreamErr.details ?? {}), correlationId: traceId, traceId };
  } else if (typeof rawErr === 'string') {
    const top = upstream as { details?: Record<string, unknown> };
    top.details = { ...(top.details ?? {}), correlationId: traceId, traceId };
  }
  return traceErrorMessage;
}

/** The non-streaming response body: the upstream JSON plus the `_builderforce` block. */
export function buildCompletionEnvelope(
  c: Context<HonoEnv>,
  input: {
    upstream: Record<string, unknown>;
    access: TenantAccess;
    /** The access the call's pool was chosen from (`completionPoolAccess`): `pool` counts THAT pool. */
    poolAccess: Pick<TenantAccess, 'effectivePlan' | 'premiumOverride'>;
    result: CompletionResult;
    traceId: string;
    llmProduct: string;
    callerUseCase: string | null;
    callerMetadata: Record<string, unknown> | null;
    caps: TokenCapUsage;
    /** Credits this answer settles for (see {@link creditsChargedOfResult}). */
    creditsCharged: number;
  },
) {
  const { upstream, access, poolAccess, result, traceId, llmProduct, callerUseCase, callerMetadata, creditsCharged } = input;
  const { usageToday, planDailyLimit } = input.caps;
  return {
    ...upstream,
    _builderforce: {
      traceId,
      resolvedModel:  result.resolvedModel,
      resolvedVendor: result.resolvedVendor,
      retries:        result.retries,
      // Per-attempt breakdown (model + vendor + code) when the cascade
      // retried before this success. Empty when the first model answered.
      // Lets callers see which vendor recovered the request and detect
      // single-vendor concentration patterns over time.
      ...(result.failovers.length > 0 ? { failovers: result.failovers } : {}),
      ...(result.cooled && result.cooled.length > 0 ? { cooled: result.cooled } : {}),
      // The output ceiling the request went upstream with — the same field the stream's terminal frame carries
      // (`vendorOutputCeiling`, `proxyDispatcher.ts`): a turn whose completion tokens reached it was cut off whatever its finish reason says.
      ...(result.maxTokens ? { maxTokens: result.maxTokens } : {}),
      pool:          modelPoolForPlan(poolAccess.effectivePlan, poolAccess.premiumOverride).length,
      product:       llmProduct,
      effectivePlan: access.effectivePlan,
      ...(access.premiumOverride ? { premium: true } : {}),
      // AI credits this answer settles for (0 on Auto, BYO-funded own-machine and failed calls).
      creditsCharged,
      ...(result.schemaRetries != null ? { schemaRetries: result.schemaRetries } : {}),
      ...(result.schemaDowngraded ? { schemaDowngraded: true } : {}),
      ...(callerUseCase     ? { useCase:    callerUseCase  } : {}),
      ...(callerMetadata    ? { metadata:   callerMetadata as Record<string, string> } : {}),
      ...(c.req.header('x-request-id') ? { requestId: c.req.header('x-request-id') } : {}),
      ...(planDailyLimit > 0 ? {
        dailyTokens: {
          used:      usageToday,
          limit:     planDailyLimit,
          remaining: Math.max(planDailyLimit - usageToday, 0),
        },
      } : {}),
    },
  };
}
