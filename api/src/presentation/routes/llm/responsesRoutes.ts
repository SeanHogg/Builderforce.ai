/**
 * POST /v1/responses — OpenAI Responses passthrough on the tenant's ChatGPT/Codex
 * subscription. Deliberately separate from /v1/chat/completions: Codex subscription tokens
 * are valid for the Codex Responses backend, not the paid api.openai.com Chat Completions API
 * used by an ordinary OpenAI API key.
 *
 * Runs the SAME gates as `/v1/chat/completions` (`runPreDispatchGates`, the token caps) and
 * writes the SAME usage rows (`logUsage`) — see `messagesRoutes` for the Anthropic sibling.
 */
import type { Hono } from 'hono';
import type { HonoEnv } from '../../../env';
import { RequestValidationError } from '../../../domain/shared/errors';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { ResponsesBody, gatewayRefusalBody, parseGatewayBody } from '../llmRoutes.schemas';
import { estimateRequestTokens, productNameForPlan, type ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { normalizeByoProvider } from '../../../application/llm/usageLedger';
import { vendorForModel } from '../../../application/llm/vendors';
import { resolveOpenAICodexResolution } from '../../../application/llm/tenantProviderKeyService';
import { postCodexResponses } from '../../../application/llm/subscriptionPassthrough';
import { meterResponsesStream, responsesUsageToLlmUsage } from '../../../application/llm/sseUsageMeter';
import { logUsage } from '../../../application/llm/gatewayUsageLog';
import { readUsageRunTelemetry } from '../../../application/llm/usageRunTelemetry';
import { enforceTokenCaps, resolveUsageSurface } from './gatewayGuards';
import { runPreDispatchGates } from './preDispatchGates';
import { isApiBilled, releaseApiHoldInBackground } from './apiWalletGate';
import type { ApiCallRecord } from '../../../application/apiWallet/apiCallPricing';
import { accessOrRefusal } from './access';

const SOURCE = 'presentation/routes/llm/responsesRoutes.ts';

/** The model a Responses body names, or `unknown`. */
export function responsesModelOf(body: unknown): string {
  const model = (body as { model?: unknown }).model;
  return typeof model === 'string' && model.trim() !== '' ? model : 'unknown';
}

/**
 * The OpenAI-shaped view of a Responses body that the shared pre-dispatch gates read
 * (`model`, `messages`, `max_tokens`) — the same trick `/v1/messages` uses for its bridge.
 */
export function responsesGateBody(body: unknown): ChatCompletionRequest {
  const { input, max_output_tokens: maxOutput, tools } = body as { input?: unknown; max_output_tokens?: unknown; tools?: unknown };
  const messages = typeof input === 'string'
    ? [{ role: 'user', content: input }]
    : Array.isArray(input) ? input : [];
  return {
    model: responsesModelOf(body),
    messages,
    ...(typeof maxOutput === 'number' ? { max_tokens: maxOutput } : {}),
    ...(Array.isArray(tools) ? { tools } : {}),
  } as unknown as ChatCompletionRequest;
}

export function mountResponsesRoutes(router: Hono<HonoEnv>): void {
  router.post('/v1/responses', async (c) => {
    const access = await accessOrRefusal(c);
    if (access instanceof Response) return access;
    const resolution = await resolveOpenAICodexResolution(c.env, access.tenantId);
    if (!resolution.auth) {
      return c.json({
        error: {
          message: resolution.reason
            ? `OpenAI subscription credential is ${resolution.reason}; reconnect it in Settings → API keys.`
            : 'Connect a ChatGPT/Codex subscription in Settings → API keys first.',
          type: 'authentication_error',
          code: `openai_subscription_${resolution.reason ?? 'not_connected'}`,
        },
      }, 401);
    }
    // Forwarded verbatim; a miss keeps this endpoint's OpenAI-style error envelope.
    const body = await parseGatewayBody(c, ResponsesBody);
    if (body instanceof RequestValidationError) {
      return c.json({ error: { message: gatewayRefusalBody(body, 'Invalid JSON body').error, type: 'invalid_request_error' } }, 400);
    }
    // The same daily burst + seat spend caps as chat completions: a subscription-funded
    // call is BYO (no platform cost) but still counts against the caller's allowance.
    // An API key's call is funded by the `api_usd` wallet instead: the SAME shared gate pipeline
    // (hold, monthly budget, volume tier) that chat completions and messages run — no copy.
    let apiCall: ApiCallRecord | null = null;
    if (isApiBilled(access)) {
      const gates = await runPreDispatchGates(c, access, responsesGateBody(body), {
        byoVendors: new Set([vendorForModel(responsesModelOf(body))]), // the subscription serves the call: BYO
        idempotencyKey: null,
      });
      if ('blocked' in gates) return gates.blocked;
      apiCall = gates.apiCall;
    } else {
      const caps = await enforceTokenCaps(c, access);
      if ('blocked' in caps) return caps.blocked;
    }
    const releaseHold = (): void => releaseApiHoldInBackground(c, access.tenantId, apiCall?.holdId);

    let upstream: Response;
    try {
      upstream = await postCodexResponses(resolution.auth, body as Record<string, unknown>, c.req.header('accept'));
    } catch (error) { /* a thrown dispatch writes no usage row: give the hold back, then fail as before */
      releaseHold();
      throw error;
    }
    const headers = new Headers(upstream.headers);
    headers.delete('set-cookie');
    headers.delete('content-encoding');

    // One usage row per answered call, on the same ledger chat completions writes.
    const usageRow = {
      tenantId: access.tenantId, userId: access.userId, llmProduct: productNameForPlan(access.effectivePlan, access.premiumOverride),
      model: responsesModelOf(body),
      retries: 0, metadata: { engine: 'responses' }, idempotencyKey: null, useCase: 'agent' as const,
      ...readUsageRunTelemetry((name) => c.req.header(name), body as { tools?: unknown }),
      tenantApiKeyId: access.tenantApiKeyId, attribution: { agentHostId: access.agentHostId },
      byo: true, byoProvider: normalizeByoProvider('openai-codex'), surface: resolveUsageSurface(c, access),
      // A row is written only for an answered call, so the passthrough's outcome is `ok`.
      apiCall: apiCall ? { ...apiCall, outcome: 'ok' as const } : null,
    };
    if (!upstream.ok) {
      releaseHold(); // no usage row will settle the hold
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    if (upstream.body && (upstream.headers.get('content-type') ?? '').includes('text/event-stream')) {
      // A disconnect before `response.completed` is charged an estimate at once (§8.5).
      const promptTokensEstimate = estimateRequestTokens(responsesGateBody(body).messages, (body as { tools?: unknown }).tools);
      const metered = meterResponsesStream(upstream.body, (usage) => logUsage(c.env, c.executionCtx, { ...usageRow, streamed: true, usage }), { promptTokensEstimate });
      return new Response(metered, { status: upstream.status, headers });
    }
    const text = await upstream.text();
    type ResponseBody = { usage?: Parameters<typeof responsesUsageToLlmUsage>[0] };
    const json = ((): ResponseBody | null => {
      try { return JSON.parse(text) as ResponseBody | null; }
      catch (error) { reportCaughtError(error, { source: SOURCE, operation: 'responsesUsageParse' }); return null; }
    })();
    if (json?.usage) logUsage(c.env, c.executionCtx, { ...usageRow, streamed: false, usage: responsesUsageToLlmUsage(json.usage) });
    else releaseHold(); // no usage row will settle the hold
    return new Response(text, { status: upstream.status, headers });
  });
}
