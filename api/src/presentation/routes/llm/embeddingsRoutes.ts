/**
 * POST /v1/embeddings — OpenAI-compatible. OpenRouter first, Voyage / Cloudflare
 * Workers AI as failover, metered onto the tenant's token budget.
 */
import { isPaidPlan } from '@builderforce/spend-contract';
import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../../env';
import { statusResponse } from '../../middleware/errorResponse';
import { RequestValidationError } from '../../../domain/shared/errors';
import { EmbeddingsBody, gatewayRefusalBody, parseGatewayBody } from '../llmRoutes.schemas';
import { productNameForPlan, type ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { dispatchEmbeddingVendor, EmbeddingCascadeExhaustedError, embeddingCostMillicents } from '../../../application/llm/embeddingVendors';
import { VendorFatalError } from '../../../application/llm/vendors/types';
import { estimateTokensFromChars } from '../../../application/llm/tokenUsage';
import { logUsage } from '../../../application/llm/gatewayUsageLog';
import { openRouterPoolKey } from '../../../application/llm/gatewayCompletionProxy';
import { enforceTokenCaps, resolveUsageSurface, resolveWorkHints } from './gatewayGuards';
import { creditGateDeps, gateCredits, holdCreditsForCall, releaseHoldInBackground } from './creditGate';
import { isApiBilled, releaseApiHoldInBackground } from './apiWalletGate';
import { runPreDispatchGates } from './preDispatchGates';
import type { ApiCallRecord } from '../../../application/apiWallet/apiCallPricing';
import type { UsageCreditRoute } from '../../../application/credits/usageCreditDebit';
import { accessOrRefusal, type TenantAccess } from './access';

export function mountEmbeddingsRoutes(router: Hono<HonoEnv>): void {
  router.post('/v1/embeddings', async (c) => {
    const access = await accessOrRefusal(c);
    if (access instanceof Response) return access;

    // Per-plan OpenRouter key (primary vendor) + Voyage failover key. The
    // embeddings cascade tries OpenRouter first, then falls over to Voyage if
    // OpenRouter's endpoint is down — so a single-vendor outage no longer fails
    // every vector workflow. Both vendors are optional; the cascade skips any
    // vendor without a key, and only 503s if NEITHER is configured.
    const openRouterKey = openRouterPoolKey(c.env, isPaidPlan(access.effectivePlan));
    if (!openRouterKey && !c.env.VOYAGE_API_KEY && !(c.env.CLOUDFLARE_AI_API_TOKEN && c.env.CLOUDFLARE_ACCOUNT_ID)) {
      return c.json({ error: 'Embeddings vendor not configured (missing OPENROUTER_API_KEY and VOYAGE_API_KEY)' }, 503);
    }

    // Loose: every key but model/input/metadata is forwarded to the embeddings vendor.
    const body = await parseGatewayBody(c, EmbeddingsBody);
    if (body instanceof RequestValidationError) {
      return c.json(gatewayRefusalBody(body, '`input` must be a string or array of strings', 'input'), 400);
    }
    // Embedding spend belongs to a ticket/project too — a RAG index rebuild is real
    // cost against real work. Validated against THIS tenant before it is written.
    const workHints = await resolveWorkHints(c, access, body.metadata);

    // Strip gateway-only fields before forwarding to the vendor.
    const { metadata, model, input, ...extraBody } = body;

    const gate = await gateEmbeddingCall(c, access, typeof model === 'string' ? model : '', input);
    if ('blocked' in gate) return gate.blocked;
    const { creditHoldId, creditRoute, apiCall } = gate;
    const releaseHold = (): void => {
      releaseHoldInBackground(c, access.tenantId, creditHoldId);
      releaseApiHoldInBackground(c, access.tenantId, apiCall?.holdId);
    };
    const envelope = (raw: Record<string, unknown>) => ({
      ...raw,
      _builderforce: {
        product: productNameForPlan(access.effectivePlan, access.premiumOverride),
        effectivePlan: access.effectivePlan,
        ...(access.premiumOverride ? { premium: true } : {}),
      },
    });

    try {
      const result = await dispatchEmbeddingVendor({
        env: { OPENROUTER_API_KEY: openRouterKey, VOYAGE_API_KEY: c.env.VOYAGE_API_KEY, CLOUDFLARE_AI_API_TOKEN: c.env.CLOUDFLARE_AI_API_TOKEN, CLOUDFLARE_ACCOUNT_ID: c.env.CLOUDFLARE_ACCOUNT_ID },
        model,
        input,
        extraBody,
      });
      // Forward the upstream's untouched OpenAI-shaped body so caller-side
      // fields survive; annotate which vendor actually resolved for diagnostics.
      const out: Record<string, unknown> = result.raw && typeof result.raw === 'object'
        ? { ...(result.raw as Record<string, unknown>) }
        : { object: result.object, data: result.data, model: result.model, ...(result.usage ? { usage: result.usage } : {}) };
      out._vendor = result.vendorUsed;

      // Meter the funded embeddings call so it counts on the token budget and
      // lands in llm_usage_log (was silently free — a cap-exhausted tenant could
      // loop it invisibly). Prefer the vendor-reported token usage; when the
      // vendor omits it, fall back to the shared ~4-char/token estimate and mark
      // the row `tokensEstimated` so it's distinguishable from a metered count.
      const inputChars = Array.isArray(input)
        ? input.reduce((n, s) => n + (typeof s === 'string' ? s.length : 0), 0)
        : (typeof input === 'string' ? input.length : 0);
      const vendorPrompt = result.usage?.prompt_tokens;
      const vendorTotal = result.usage?.total_tokens;
      const tokensEstimated = vendorPrompt == null && vendorTotal == null;
      const promptTokens = vendorPrompt ?? estimateTokensFromChars(inputChars);
      const totalTokens = vendorTotal ?? promptTokens;
      const embeddingCost = embeddingCostMillicents(result.model, promptTokens);
      logUsage(c.env, c.executionCtx, {
        tenantId: access.tenantId, userId: access.userId,
        llmProduct: productNameForPlan(access.effectivePlan, access.premiumOverride),
        model: result.model, streamed: false,
        // Embeddings have no completion tokens.
        usage: { promptTokens, completionTokens: 0, totalTokens },
        useCase: 'embedding',
        // Input-only pricing from the embedding catalog (free tiers 0); an undeclared model
        // is priced by the price book in the usage writer. The credit debit follows the row.
        ...(embeddingCost !== undefined ? { costUsdMillicentsOverride: embeddingCost } : {}),
        metadata: { vendor: result.vendorUsed, ...(tokensEstimated ? { tokensEstimated: true } : {}) },
        tenantApiKeyId: access.tenantApiKeyId,
        attribution: { agentHostId: access.agentHostId, ...workHints },
        // Funded (operator key) — byo defaults false, so the row is always billable.
        surface: resolveUsageSurface(c, access),
        creditHoldId, creditRoute,
        // A `bfk_*` key's row is charged to the `api_usd` wallet and settles its hold (§8.4).
        apiCall: apiCall ? { ...apiCall, outcome: 'ok' as const } : null,
      });

      return c.json(envelope(out), 200);
    } catch (err) {
      releaseHold(); // no usage row was written for a failed dispatch
      // 400 bad payload — failover won't help, surface as-is.
      if (err instanceof VendorFatalError) {
        return statusResponse(c, envelope({ error: err.message }), err.status, { source: 'presentation/routes/llm/embeddingsRoutes.ts', operation: 'vendorFatal' }, err);
      }
      // Every vendor failed (outage on all configured providers).
      if (err instanceof EmbeddingCascadeExhaustedError) {
        return c.json(envelope({ error: err.message, attempts: err.attempts }), 502);
      }
      throw err;
    }
  });
}

/** What the gate settled for an embedding: the hold to settle and, for a `bfk_*` key, the API wallet's facts. */
type EmbeddingGate = { blocked: Response } | {
  creditHoldId: string | null;
  creditRoute: UsageCreditRoute;
  apiCall: ApiCallRecord | null;
};

/**
 * Gate an embedding before the funded vendor call. A `bfk_*` API key runs the SAME pre-dispatch
 * pipeline chat completions and messages run (the `api_usd` hold, monthly budget and volume tier),
 * so its embedding is charged to the API wallet, not to the plan's credits. Every other caller
 * meets the daily burst / seat spend cap, then the credit gate: an embedding is an unpinned model
 * call, so it is never refused for a missing pin, is not counted against Auto's request window, and
 * places the one-credit minimum hold when the tenant can fund a paid call.
 */
async function gateEmbeddingCall(c: Context<HonoEnv>, access: TenantAccess, model: string, input: unknown): Promise<EmbeddingGate> {
  if (isApiBilled(access)) {
    const gates = await runPreDispatchGates(c, access, embeddingsGateBody(model, input), { byoVendors: new Set(), idempotencyKey: null });
    if ('blocked' in gates) return gates;
    return { creditHoldId: null, creditRoute: { freeRoute: false, unmetered: false }, apiCall: gates.apiCall };
  }
  const capResult = await enforceTokenCaps(c, access);
  if ('blocked' in capResult) return capResult;
  const deps = creditGateDeps(c);
  const credit = await gateCredits(access, { pinnedModel: '', premiumSelected: false, byoVendors: new Set(), consultAutoWindow: false }, deps);
  if ('blocked' in credit) return credit;
  const hold = await holdCreditsForCall(access, { model, messages: [] }, { ...credit, pinnedModel: '' }, deps);
  if ('blocked' in hold) return hold;
  return { creditHoldId: hold.creditHoldId, creditRoute: { freeRoute: credit.policy.autoOnly, unmetered: credit.policy.unmetered }, apiCall: null };
}

/** The embedding as the API gate sizes it: the input is the prompt, and an embedding has no output. */
export function embeddingsGateBody(model: string, input: unknown): ChatCompletionRequest {
  const texts = Array.isArray(input) ? input.filter((s): s is string => typeof s === 'string') : typeof input === 'string' ? [input] : [];
  return { model, messages: [{ role: 'user', content: texts.join('\n') }], max_tokens: 1 } as unknown as ChatCompletionRequest;
}
