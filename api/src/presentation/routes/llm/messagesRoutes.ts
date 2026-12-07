/**
 * Vendor-native completion surfaces beside the OpenAI-compatible chat endpoint:
 *
 * POST /v1/responses — OpenAI Responses passthrough on the tenant's ChatGPT/Codex
 *                      subscription.
 * POST /v1/messages  — Anthropic Messages for the BuilderForce-V2 (Claude Agent SDK)
 *                      runner: BYO Anthropic passthrough, else our pool via the
 *                      Messages ⇄ OpenAI bridge.
 *
 * Both run the SAME gates as `/v1/chat/completions` (`preDispatchGates`, the token caps)
 * and write the SAME usage rows (`logUsage`); `/v1/messages` differs only in its
 * Anthropic-shaped errors (`anthropicErrors`) and wire format.
 */
import { isPaidPlan } from '@builderforce/spend-contract';
import type { Hono } from 'hono';
import type { HonoEnv } from '../../../env';
import { RequestValidationError } from '../../../domain/shared/errors';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { ResponsesBody, gatewayRefusalBody, parseGatewayBody } from '../llmRoutes.schemas';
import { estimateRequestTokens, newTraceId, productNameForPlan, type ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { byoProviderStamp, normalizeByoProvider } from '../../../application/llm/usageLedger';
import { EMPTY_USAGE } from '../../../application/llm/proxyTypes';
import { vendorForModel } from '../../../application/llm/vendors';
import {
  isCloudAgentExecutionRequest,
  classifyCloudByoAnthropic,
  cloudByoFailureBody,
  CLOUD_BYO_FAILURE_STATUS,
} from '../../../application/llm/cloudByoPolicy';
import {
  resolveAnthropicResolution,
  resolveOpenAICodexResolution,
  resolveTenantLlmCredentials,
  byoVendorIdsFromCredentials,
} from '../../../application/llm/tenantProviderKeyService';
import { byoPassthroughTraceResult } from '../../../application/llm/byoPassthroughTrace';
import { withClaudeCodeSystemPrompt, ANTHROPIC_OAUTH_BETA } from '../../../application/llm/anthropicOAuth';
import { anthropicUsageToLlmUsage } from '../../../application/llm/anthropicSseUsage';
import { meterAnthropicStream, meterResponsesStream, responsesUsageToLlmUsage } from '../../../application/llm/sseUsageMeter';
import {
  anthropicToOpenAiRequest,
  openAiToAnthropicMessage,
  createAnthropicStreamEncoder,
  pipeOpenAiSseToAnthropic,
  type AnthropicMessagesRequest,
} from '../../../application/llm/anthropicMessagesBridge';
import { proxyForCompletion, tenantCanSelfFund } from '../../../application/llm/gatewayCompletionProxy';
import { logFailovers, logProviderAuthAlerts, logUsage } from '../../../application/llm/gatewayUsageLog';
import { readUsageRunTelemetry } from '../../../application/llm/usageRunTelemetry';
import { logTrace, logStreamedTrace } from '../../../application/llm/traceLogger';
import { recordUndispatchedAnswer } from '../../../application/llm/tenantProxy';
import { isUndispatchedOutcome } from '../../../application/llm/deterministic/deterministicCompletion';
import { enforceTokenCaps, resolveUsageSurface, resolveWorkHints } from './gatewayGuards';
import { readIdempotencyKey, runPreDispatchGates, storeIdempotentResponse } from './preDispatchGates';
import { proxyCompletionOptions } from './proxyCompletionOptions';
import { releaseHoldInBackground } from './creditGate';
import { isApiBilled, releaseApiHoldInBackground } from './apiWalletGate';
import { apiOutcomeOfStatus, type ApiCallRecord } from '../../../application/apiWallet/apiCallPricing';
import { creditsChargedOfResult, CREDITS_CHARGED_HEADER } from './chatCompletionResponse';
import { anthropicErrorBody, toAnthropicErrorResponse } from './anthropicErrors';
import { requireTenantAccess, respondToAccessError, type TenantAccess } from './access';

const SOURCE = 'presentation/routes/llm/messagesRoutes.ts';

/** The JSON body of an upstream response, or null — reported, since a null here means no usage row. */
async function readJsonBody<T>(res: Response, operation: string): Promise<T | null> {
  try { return (await res.json()) as T; }
  catch (error) { reportCaughtError(error, { source: SOURCE, operation }); return null; }
}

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

type UpstreamUsage = { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };

export function mountMessagesRoutes(router: Hono<HonoEnv>): void {
  // OpenAI Responses-compatible surface backed by the tenant's own ChatGPT/Codex
  // subscription. This is deliberately separate from /v1/chat/completions: Codex
  // subscription tokens are valid for the Codex Responses backend, not the paid
  // api.openai.com Chat Completions API used by an ordinary OpenAI API key.
  router.post('/v1/responses', async (c) => {
    let access: TenantAccess;
    try { access = await requireTenantAccess(c); } catch (err) { return respondToAccessError(c, err); }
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
      upstream = await fetch('https://chatgpt.com/backend-api/codex/responses', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${resolution.auth.accessToken}`,
          'ChatGPT-Account-Id': resolution.auth.accountId,
          accept: c.req.header('accept') ?? 'application/json',
        },
        body: JSON.stringify({ ...body, store: false }),
      });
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

  // -----------------------------------------------------------------------
  // POST /v1/messages — Anthropic-Messages endpoint for the BuilderForce-V2
  // (Claude Agent SDK) runner, which points ANTHROPIC_BASE_URL at `${api}/llm`.
  // The Agent SDK only needs an Anthropic-Messages-compatible endpoint + any
  // auth token (the Ollama pattern), so a tenant Anthropic key is OPTIONAL:
  //   • BYO key present → pass through to api.anthropic.com with that key.
  //   • No key (default) → serve from OUR multi-vendor model pool by translating
  //     Messages ⇄ our OpenAI-compatible proxy.
  // Usage is metered on the tenant's ledger either way.
  // -----------------------------------------------------------------------
  router.post('/v1/messages', async (c) => {
    let access: TenantAccess;
    try { access = await requireTenantAccess(c); } catch (err) { return respondToAccessError(c, err); }

    let bodyText = await c.req.text();
    let parsed: AnthropicMessagesRequest & { stream?: boolean; model?: unknown };
    try { parsed = JSON.parse(bodyText) as AnthropicMessagesRequest & { stream?: boolean; model?: unknown }; }
    catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'messagesParseBody' });
      return c.json(anthropicErrorBody(400, 'invalid JSON body'), 400);
    }
    const streamed = parsed.stream === true;
    const model = typeof parsed.model === 'string' ? parsed.model : 'unknown';
    const product = productNameForPlan(access.effectivePlan, access.premiumOverride);
    const keyRead = readIdempotencyKey(c);
    if ('blocked' in keyRead) return toAnthropicErrorResponse(keyRead.blocked);
    const { idempotencyKey } = keyRead;
    // Which ticket/project this spend belongs to — validated against THIS tenant, so a
    // caller cannot bill another workspace's ticket. Resolved once for both branches.
    const workHints = await resolveWorkHints(c, access, (parsed as { metadata?: unknown }).metadata);
    // The run's entry point + turn index the client stated, and the tool-schema cost
    // measured off this request's own `tools` (PRD 35 §8.2) — the same on every branch.
    const runTelemetry = readUsageRunTelemetry((name) => c.req.header(name), parsed as { tools?: unknown });

    // The tenant's Anthropic credential — an API key OR a connected Claude Pro/Max
    // subscription (OAuth, auto-refreshed) — plus every other connected account, so the
    // gates see the same BYO vendors chat completions does. The full Anthropic
    // resolution is kept so a CONNECTED-but-unusable credential can be reported with
    // its reason rather than looking like "nothing connected".
    const [anthropicResolution, tenantCreds] = await Promise.all([
      resolveAnthropicResolution(c.env, access.tenantId),
      resolveTenantLlmCredentials(c.env, access.tenantId),
    ]);

    // ── Cloud-agent execution: fail closed, never bill the platform key ─────
    // A cloud agent run executes on the WORKSPACE's own credential by contract
    // (GAP-B2/B4). Scoped to requests that DECLARE themselves a cloud execution, so
    // web/VSIX/on-prem chat keeps its platform-pool floor unchanged.
    if (isCloudAgentExecutionRequest((name) => c.req.header(name))) {
      const gate = classifyCloudByoAnthropic(anthropicResolution);
      if (!gate.ok) return c.json(cloudByoFailureBody(gate), CLOUD_BYO_FAILURE_STATUS);
    }
    const anthropicAuth = anthropicResolution.auth;

    // ── The SAME gates as /v1/chat/completions ──────────────────────────────
    // Run on the OpenAI-shaped view of the request (the gates read `model`, `strict`,
    // `max_tokens`) — which is also what the pool dispatches, so one body for both.
    // Determinism for non-Anthropic on-prem BYO: a model of a vendor the tenant has
    // connected is HARD-PINNED (modelStrict) so the run rides their own account instead
    // of the gateway silently cascading onto our free pool.
    const { vendorKeys: tenantVendorKeys } = tenantCreds;
    const byoVendors = byoVendorIdsFromCredentials(tenantCreds);
    const body = anthropicToOpenAiRequest(parsed) as unknown as ChatCompletionRequest;
    for (const flag of ['strict', 'modelStrict'] as const) {
      if ((parsed as Record<string, unknown>)[flag] !== undefined) (body as Record<string, unknown>)[flag] = (parsed as Record<string, unknown>)[flag];
    }
    if (typeof parsed.model === 'string' && byoVendors.has(vendorForModel(parsed.model))) body.modelStrict = true;
    const gates = await runPreDispatchGates(c, access, body, { byoVendors, idempotencyKey });
    if ('blocked' in gates) return toAnthropicErrorResponse(gates.blocked);
    const { premiumSelected, pinnedModel, creditHoldId, creditPolicy, apiCall } = gates;
    // A call the `api_usd` wallet funds is served from the funded (Pro) pool whatever the account's plan.
    const poolAccess = apiCall ? { ...access, premiumOverride: true } : access;
    // How the gateway routed + metered a pool call; a BYO passthrough is never an Auto route.
    const creditRoute = { freeRoute: creditPolicy.autoOnly, unmetered: creditPolicy.unmetered };
    // A hold the call placed is given back whenever no usage row will settle it.
    const releaseHold = (): void => {
      releaseHoldInBackground(c, access.tenantId, creditHoldId);
      releaseApiHoldInBackground(c, access.tenantId, apiCall?.holdId);
    };
    // A clamped ceiling must reach the passthrough body too, not only the translated one.
    if (typeof parsed.max_tokens === 'number' && body.max_tokens !== undefined && body.max_tokens < parsed.max_tokens) {
      parsed.max_tokens = body.max_tokens;
      bodyText = JSON.stringify(parsed);
    }

    // The fields every usage row of the BYO passthrough shares (the connected Anthropic
    // credential serves the call, so name it — an unstamped byo row can't attribute).
    const byoRow = {
      tenantId: access.tenantId, userId: access.userId, llmProduct: product, model,
      retries: 0, metadata: { engine: 'agent' }, idempotencyKey, useCase: 'agent' as const, ...runTelemetry,
      tenantApiKeyId: access.tenantApiKeyId, attribution: { agentHostId: access.agentHostId, ...workHints },
      byo: true, byoProvider: 'anthropic', surface: resolveUsageSurface(c, access),
      creditHoldId, creditRoute: { freeRoute: false, unmetered: creditPolicy.unmetered },
      // A row is written only for an answered call, so the passthrough's outcome is `ok`.
      apiCall: apiCall ? { ...apiCall, outcome: 'ok' as const } : null,
    };

    // ── BYO Anthropic credential → pass through to real Anthropic ───────────
    if (anthropicAuth) {
      const isOAuth = anthropicAuth.mode === 'oauth';
      // OAuth subscription tokens require the Claude Code identity as the first
      // system block; an API key passes the caller's body through verbatim.
      const outboundBody = isOAuth
        ? JSON.stringify(withClaudeCodeSystemPrompt(parsed as unknown as Record<string, unknown>))
        : bodyText;
      // Merge any caller-supplied beta flags with the mandatory oauth beta.
      const callerBeta = c.req.header('anthropic-beta');
      const betaHeader = isOAuth
        ? (callerBeta && !callerBeta.includes(ANTHROPIC_OAUTH_BETA) ? `${callerBeta},${ANTHROPIC_OAUTH_BETA}` : ANTHROPIC_OAUTH_BETA)
        : callerBeta;
      const startedAt = Date.now();
      const upstream = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(isOAuth
            ? { authorization: `Bearer ${anthropicAuth.accessToken}` }
            : { 'x-api-key': anthropicAuth.key }),
          'anthropic-version': c.req.header('anthropic-version') ?? '2023-06-01',
          ...(betaHeader ? { 'anthropic-beta': betaHeader } : {}),
        },
        body: outboundBody,
      });

      // No cascade ran, so the trace adapts the single passthrough dispatch (`byoPassthroughTraceResult`).
      const byoTrace = {
        traceId: newTraceId(), surface: 'agent', tenantId: access.tenantId, userId: access.userId, agentHostId: access.agentHostId,
        tenantApiKeyId: access.tenantApiKeyId, llmProduct: product, effectivePlan: access.effectivePlan,
        premiumOverride: access.premiumOverride, useCase: 'agent', idempotencyKey,
        requestBody: body as unknown as Record<string, unknown>,
        result: byoPassthroughTraceResult({ model, vendor: 'anthropic', status: upstream.status, startedAt }),
      };

      if (!streamed || !upstream.ok) {
        const json = await readJsonBody<{ usage?: UpstreamUsage }>(upstream, 'messagesByoReadBody');
        const usage = upstream.ok && json?.usage
          ? anthropicUsageToLlmUsage({
              inputTokens: json.usage.input_tokens ?? 0,
              outputTokens: json.usage.output_tokens ?? 0,
              cacheReadTokens: json.usage.cache_read_input_tokens ?? 0,
              cacheCreationTokens: json.usage.cache_creation_input_tokens ?? 0,
            })
          : null;
        if (usage) logUsage(c.env, c.executionCtx, { ...byoRow, traceId: byoTrace.traceId, streamed: false, usage });
        else releaseHold(); // no usage row will settle the hold
        logTrace(c.env, c.executionCtx, { ...byoTrace, streamed: false, usage, responseBody: json, errorMessage: upstream.ok ? null : `upstream ${upstream.status}` });
        const status = json ? upstream.status : 502;
        const payload = JSON.stringify(json ?? anthropicErrorBody(502, 'upstream returned an unreadable response'));
        storeIdempotentResponse(c, access, gates, idempotencyKey, status, payload);
        return new Response(payload, { status, headers: { 'content-type': 'application/json' } });
      }

      if (!upstream.body) {
        releaseHold();
        return c.json(anthropicErrorBody(502, 'no upstream body'), 502);
      }
      // Metered AS it streams — the frames are parsed incrementally, the body never held —
      // and traced from the same metered usage when the stream ends.
      const metered = meterAnthropicStream(upstream.body, (usage) => {
        logUsage(c.env, c.executionCtx, { ...byoRow, traceId: byoTrace.traceId, streamed: true, usage });
        logTrace(c.env, c.executionCtx, { ...byoTrace, streamed: true, usage, responseBody: null, errorMessage: null });
      }, { promptTokensEstimate: estimateRequestTokens(body.messages, (body as { tools?: unknown }).tools) });
      return new Response(metered, {
        status: upstream.status,
        headers: { 'content-type': upstream.headers.get('content-type') ?? 'text/event-stream', 'cache-control': 'no-cache' },
      });
    }

    // ── No BYO ANTHROPIC key → serve via Messages ⇄ OpenAI translation ──────
    // The tenant may still bring a non-Anthropic account (Kimi, OpenAI, Meta, …), so the
    // pool-key check comes after their credentials are known: refusing them for a missing
    // OPENROUTER key would blame our pool for a turn that never needed it.
    const isPro = poolAccess.premiumOverride || isPaidPlan(access.effectivePlan);
    const requiredKey = isPro ? c.env.OPENROUTER_API_KEY_PRO ?? c.env.OPENROUTER_API_KEY : c.env.OPENROUTER_API_KEY;
    if (!requiredKey && !tenantCanSelfFund({ vendorKeys: tenantVendorKeys })) {
      releaseHold();
      return c.json(anthropicErrorBody(503, 'LLM proxy not configured', 'proxy_unconfigured'), 503);
    }
    const traceId = newTraceId();
    const messageId = `msg_${traceId}`;
    // The SAME proxy options chat completions builds (`proxyCompletionOptions`): credit
    // policy (Auto-only / no paid overflow), host egress, funding order and every connected credential.
    const requestedRouting = (parsed as { routingMode?: unknown }).routingMode;
    const service = proxyForCompletion(c.env, poolAccess, body, await proxyCompletionOptions(c, access, tenantCreds, byoVendors, {
      source: SOURCE,
      creditPolicy,
      ...(requestedRouting === 'auto' || requestedRouting === 'byo_pool' ? { routingMode: requestedRouting } : {}),
    }));
    let result: Awaited<ReturnType<typeof service.complete>>;
    try {
      result = await service.complete(body, undefined, traceId);
    } catch (error) { /* a thrown dispatch writes no usage row: give the hold back, then fail as before */
      releaseHold();
      throw error;
    }
    logFailovers(c.env, c.executionCtx, result.failovers, { tenantId: access.tenantId, requestId: traceId });
    logProviderAuthAlerts(c.env, c.executionCtx, access.tenantId, result.failovers);

    // An UNDISPATCHED answer (response-cache hit, deterministic step) is never metered as
    // spend, and a failed dispatch charges nothing: either way the hold goes back to the wallet.
    const undispatched = isUndispatchedOutcome(result.outcome);
    if (undispatched || !result.response.ok) releaseHold();
    const premiumServed = premiumSelected && result.resolvedModel === pinnedModel;
    const usageRow = {
      tenantId: access.tenantId, userId: access.userId, llmProduct: product, model: result.resolvedModel,
      retries: result.retries,
      metadata: { engine: 'agent', resolvedModel: result.resolvedModel }, idempotencyKey,
      useCase: 'agent' as const, tenantApiKeyId: access.tenantApiKeyId, ...runTelemetry,
      attribution: { agentHostId: access.agentHostId, ...workHints }, traceId,
      paidOverflow: result.paidOverflow,
      byo: result.byoFunded ?? false,
      byoProvider: byoProviderStamp(result),
      premium: premiumServed,
      surface: resolveUsageSurface(c, access),
      creditHoldId, creditRoute,
      apiCall: apiCall ? { ...apiCall, outcome: apiOutcomeOfStatus(result.response.status) } : null,
    };
    const traceBase = {
      traceId, surface: 'agent', tenantId: access.tenantId, userId: access.userId, agentHostId: access.agentHostId,
      tenantApiKeyId: access.tenantApiKeyId, llmProduct: product, effectivePlan: access.effectivePlan,
      premiumOverride: access.premiumOverride, result, useCase: 'agent', idempotencyKey,
      requestBody: body as unknown as Record<string, unknown>,
    };
    if (undispatched) {
      const served = recordUndispatchedAnswer(c.env, { tenantId: access.tenantId, userId: access.userId, projectId: workHints.projectId ?? null }, result);
      if (served) c.executionCtx.waitUntil(served);
    }

    // A refused/failed dispatch answers in Anthropic's error shape, never as a translated message.
    if (!result.response.ok) {
      const refusal = await toAnthropicErrorResponse(result.response);
      logTrace(c.env, c.executionCtx, { ...traceBase, streamed: false, usage: null, responseBody: null, errorMessage: `upstream ${result.response.status}` });
      return refusal;
    }

    if (streamed && result.response.body) {
      const encoder = createAnthropicStreamEncoder({ messageId, model: result.resolvedModel });
      // The trace tee writes the diagnostic trace when the stream ends; the translator is
      // the ONE meter — its wire → ledger mapping carries the cache and reasoning tiers.
      const traced = logStreamedTrace(
        c.env, c.executionCtx,
        { ...traceBase, streamed: true, responseBody: null, errorMessage: null },
        result.response.body,
      );
      const stream = pipeOpenAiSseToAnthropic(traced ?? result.response.body, encoder, (usage) => {
        if (!undispatched) logUsage(c.env, c.executionCtx, { ...usageRow, streamed: true, usage });
      }, { promptTokensEstimate: estimateRequestTokens(body.messages, (body as { tools?: unknown }).tools) });
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-builderforce-model': result.resolvedModel },
      });
    }

    const openaiJson = await readJsonBody<Record<string, unknown>>(result.response, 'messagesReadPoolBody');
    if (!undispatched) {
      logUsage(c.env, c.executionCtx, {
        ...usageRow, streamed: false,
        usage: result.usage ?? EMPTY_USAGE,
      });
    }
    logTrace(c.env, c.executionCtx, { ...traceBase, streamed: false, usage: result.usage ?? null, responseBody: openaiJson, errorMessage: null });
    const message = JSON.stringify(openAiToAnthropicMessage(openaiJson, result.resolvedModel, messageId));
    storeIdempotentResponse(c, access, gates, idempotencyKey, result.response.status, message);
    // What this answer settles for, in credits (the usage-row debit's own rule). A stream
    // has no total until it ends, so only this non-streaming answer reports it.
    const creditsCharged = await creditsChargedOfResult(c.env, {
      plan: access.effectivePlan, result, surface: resolveUsageSurface(c, access), route: creditRoute, dispatched: !undispatched,
    });
    return new Response(message, {
      status: result.response.status,
      headers: {
        'content-type': 'application/json',
        'x-builderforce-model': result.resolvedModel,
        [CREDITS_CHARGED_HEADER]: String(creditsCharged),
      },
    });
  });
}
