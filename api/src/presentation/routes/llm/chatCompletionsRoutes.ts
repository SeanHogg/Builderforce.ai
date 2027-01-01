/**
 * POST /v1/chat/completions — the OpenAI-compatible, multi-vendor cascade.
 *
 * The handler is the sequence; its steps live beside it: the logged-out guest path
 * (`guestChat`), the pre-dispatch gates (`chatCompletionGates`), model-ref expansion
 * and the response derivations (`application/llm/gatewayChatSupport`), and the
 * header/envelope shaping (`chatCompletionResponse`).
 */
import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../../env';
import { getClientIp, getUserAgent } from '../../middleware/requestClaims';
import { newTraceId, estimateRequestTokens } from '../../../application/llm/LlmProxyService';
import { parseClientReasoningIntent } from '../../../application/llm/reasoningCapability';
import { byoProviderStamp } from '../../../application/llm/usageLedger';
import { EMPTY_USAGE } from '../../../application/llm/proxyTypes';
import { logTrace, logStreamedTrace } from '../../../application/llm/traceLogger';
import { requestDb } from '../../../application/shared/dbHandle';
import { roleRoutingStats } from '../../../application/llm/routingTable';
import { resolveTenantLlmCredentials, byoVendorIdsFromCredentials } from '../../../application/llm/tenantProviderKeyService';
import { recordUndispatchedAnswer } from '../../../application/llm/tenantProxy';
import { isUndispatchedOutcome } from '../../../application/llm/deterministic/deterministicCompletion';
import { pricesForCall } from '../../../application/llm/catalogView';
import { GUEST_TOKEN_PREFIX } from '../../../application/guest/guestToken';
import { freeCompletionProxy, proxyCanServe, proxyForCompletion, requestedRoutingMode } from '../../../application/llm/gatewayCompletionProxy';
import { cleanByoVendors } from '@builderforce/model-catalog';
import { requestByoRotation } from './requestByoRotation';
import { expandGatewayModelRefs, recordGatewayChatModelActivity } from '../../../application/llm/gatewayChatSupport';
import { logCascadeFailovers, logUsage } from '../../../application/llm/gatewayUsageLog';
import { readUsageRunTelemetry } from '../../../application/llm/usageRunTelemetry';
import { isModelRole } from '@builderforce/agent-tools';
import { isArcStage } from '@builderforce/workload';
import { resolveCallerAttribution, resolveUsageSurface } from './gatewayGuards';
import { callFunding, readIdempotencyKey, runPreDispatchGates, storeIdempotentResponse } from './preDispatchGates';
import { proxyCompletionOptions } from './proxyCompletionOptions';
import { servedProduct } from './completionPoolAccess';
import { buildCompletionEnvelope, buildCompletionHeaders, creditsChargedOfResult, CREDITS_CHARGED_HEADER, stampTraceIdOnError } from './chatCompletionResponse';
import { releaseHoldInBackground } from './creditGate';
import { releaseApiHoldInBackground } from './apiWalletGate';
import { apiOutcomeOfStatus } from '../../../application/apiWallet/apiCallPricing';
import { apiAnswerHeaders, apiRouterHeaders } from './apiCallHeaders';
import { handleGuestChat } from './guestChat';
import type { CreditPolicy } from '../../../application/credits/creditPolicy';
import { accessOrRefusal, type TenantAccess } from './access';
import { readChatBody } from './chatBody';

export function mountChatCompletionsRoutes(router: Hono<HonoEnv>): void {
  router.post('/v1/chat/completions', completionHandler(false));
  // A separate URL makes an old gateway fail closed instead of ignoring a funding hint.
  const free = completionHandler(true);
  router.post('/v1/free/chat/completions', async (c) => {
    const response = await free(c);
    if (response.ok) response.headers.set('x-builderforce-funding', 'free-only');
    return response;
  });
}

function traceRequest(c: Context<HonoEnv>) {
  const consumerRequestId = c.req.header('x-request-id') ?? c.req.header('x-correlation-id') ?? null;
  const requestIp = getClientIp(c);
  const reqOrigin = c.req.header('Origin') ?? null;
  const reqUserAgent = getUserAgent(c);
  return { consumerRequestId, requestIp, reqOrigin, reqUserAgent };
}

async function chatRouting(
  c: Context<HonoEnv>, access: TenantAccess, bodyAny: Record<string, unknown>,
  tenantCreds: Awaited<ReturnType<typeof resolveTenantLlmCredentials>>, byoVendors: ReadonlySet<string>,
  creditPolicy: CreditPolicy, freeOnly: boolean,
) {
  // The free endpoint accepts no provider selection and must never consult tenant accounts.
  if (freeOnly) return { proxyOptions: null, byoRotation: {}, unresolvedReasons: {} };
  const routingMode = requestedRoutingMode(bodyAny.routingMode);
  if (bodyAny.routingMode != null && routingMode == null) delete bodyAny.routingMode;
  // Credit policy (Auto-only / no paid overflow), host egress, funding order, credentials —
  // built ONE way for every completion surface (`proxyCompletionOptions`).
  const proxyOptions = await proxyCompletionOptions(c, access, tenantCreds, byoVendors, {
    source: 'presentation/routes/llm/chatCompletionsRoutes.ts',
    creditPolicy,
    ...(routingMode ? { routingMode } : {}),
  });
  // A host may split the pool around a locally dispatched account. Never forward routing metadata upstream.
  const requestedVendors = cleanByoVendors(bodyAny.byoVendors);
  delete bodyAny.byoVendors;
  const byoRotation = await requestByoRotation(c, access, {
    source: 'presentation/routes/llm/chatCompletionsRoutes.ts',
    ...(routingMode ? { requested: routingMode } : {}),
  });
  if (routingMode === 'byo_pool' && requestedVendors.length) byoRotation.byoVendors = requestedVendors;
  return { proxyOptions, byoRotation, unresolvedReasons: proxyOptions.byoDiagnostics.unresolvedReasons };
}

function completionHandler(freeOnly: boolean) {
  return async (c: Context<HonoEnv>): Promise<Response> => {
    // Logged-out guest chat: a `bfguest_*` bearer routes to the isolated guest
    // handler BEFORE the tenant auth path ever runs (see handleGuestChat).
    if ((c.req.header('Authorization') ?? '').startsWith(`Bearer ${GUEST_TOKEN_PREFIX}`)) {
      return handleGuestChat(c, freeOnly);
    }

    const access = await accessOrRefusal(c);
    if (access instanceof Response) return access;

    const body = await readChatBody(c, freeOnly);
    if (body instanceof Response) return body;

    // ── Client reasoning intent (VS Code chat "Thinking" toggle) ───────────
    // OPTIONAL vendor-neutral `reasoning: { level: 'low'|'medium'|'high' }`, omitted
    // entirely when the toggle is off (so today's requests stay byte-identical).
    // Validate + CANONICALIZE here, at the trust boundary: only the matched level
    // survives, so no arbitrary client-shaped `reasoning` object travels further, and a
    // garbage value degrades to today's behaviour instead of erroring. The actual
    // model-family mapping happens in the proxy's dispatch(), against the model the
    // cascade RESOLVES rather than the id the client asked for.
    //
    // Cost: extended thinking bills as output tokens, so it is already bounded by the
    // per-tenant daily + monthly gates in `enforceTokenCaps` below. NOTE: the anthropic
    // vendor raises max_tokens to fit an enabled thinking budget, so a thinking turn can
    // exceed the plan's max_tokens clamp applied below — a plan-tier gate on
    // `level: 'high'` is the natural hook if that ceiling ever needs to be hard.
    const reasoningIntent = parseClientReasoningIntent((body as Record<string, unknown>).reasoning);
    if (reasoningIntent) (body as Record<string, unknown>).reasoning = { level: reasoningIntent.thinkLevel };
    else delete (body as Record<string, unknown>).reasoning;

    // ── Model-ref expansion (project Evermind / tenant model / workforce) ──
    const bodyAny = body as Record<string, unknown>;
    if (!freeOnly) await expandGatewayModelRefs(c.env, () => requestDb(c), access.tenantId, bodyAny);

    // Capture SDK transport metadata for usage logging — the body's `metadata`
    // and `useCase` are consumed here and stripped before vendor dispatch
    // (see STANDARD_BODY_FIELDS).
    const callerUseCase  = typeof bodyAny.useCase === 'string' ? bodyAny.useCase : null;
    // Ticket/project attribution for this row — header first, then `metadata`, each
    // validated against THIS tenant (see `usageWorkHints`). Without it every gateway
    // and image row lands with a NULL ticket and vanishes from the cost rollups.
    // Chat attribution too: a chat id that is not this tenant's is dropped (PRD 36, D2).
    const { workHints, callerMetadata } = await resolveCallerAttribution(c, access, bodyAny);
    // The ONE key grammar (`application/shared/idempotentReplay.ts`) — the same the
    // `idempotentReplay` middleware enforces on the outbox-replayed writes.
    const keyRead = readIdempotencyKey(c);
    if ('blocked' in keyRead) return keyRead.blocked;
    const { idempotencyKey } = keyRead;

    // Resolve the tenant's Claude subscription token AND BYO api-keys up front (one
    // round-trip) — needed both for the strict-pin gate below and for the proxy.
    // The subscription powers direct-Claude; the BYO keys override the operator
    // keys for their vendors so the tenant's own account serves the call ($0 to us,
    // metered byo). The connected vendors also unlock free-plan model choice.
    const tenantCreds = freeOnly ? {
      anthropicOAuthToken: null, vendorKeys: {}, configuredProviders: [], unresolvedReasons: {}, vendorPriority: [],
    } : await resolveTenantLlmCredentials(c.env, access.tenantId);
    // DISPATCH vendor ids — a connected subscription rides `openai-codex` / `xai-oauth`.
    const byoVendors = byoVendorIdsFromCredentials(tenantCreds);

    // Strict-pin, premium, token caps, idempotent replay and the `max_tokens` clamp —
    // the ONE sequence `/v1/messages` runs too (`preDispatchGates`).
    const gates = await runPreDispatchGates(c, access, body, { byoVendors, idempotencyKey, freeOnly });
    if ('blocked' in gates) return gates.blocked;
    const { premiumSelected, pinnedModel, caps: capResult, creditHoldId, creditPolicy, apiCall } = gates;
    const { poolAccess: fundedPool, isPro, creditRoute, releaseHold } = callFunding(c, access, gates);
    const poolAccess = freeOnly ? { ...fundedPool, effectivePlan: 'free' as const, premiumOverride: false } : fundedPool;

    // Validate required key for the active plan up-front so callers get a clear 503.
    if (!proxyCanServe(c.env, !freeOnly && isPro, tenantCreds)) {
      releaseHold();
      return c.json({
        error: !freeOnly && isPro
          ? 'LLM proxy not configured (missing OPENROUTER_API_KEY_PRO or OPENROUTER_API_KEY)'
          : 'LLM proxy not configured (missing OPENROUTER_API_KEY)',
      }, 503);
    }

    const traceId = newTraceId();
    const { consumerRequestId, requestIp, reqOrigin, reqUserAgent } = traceRequest(c);
    const { proxyOptions, byoRotation, unresolvedReasons } = await chatRouting(
      c, access, bodyAny, tenantCreds, byoVendors, creditPolicy, freeOnly,
    );
    // What kind of call this is, for the usage row — validated so a client can never write
    // an arbitrary string into the ledger. The proxy reads the same field to order the seed.
    const bodyRole = isModelRole(bodyAny.role) ? bodyAny.role : null;
    // What each model has actually delivered in THIS role (finest scope with evidence).
    // Orders the tenant's connected accounts AND the plan pool, so it is read with or
    // without a connected provider — but only for a role the system chooses for:
    // `roleRoutingStats` returns nothing for analysis and chat, which keep the tenant's
    // order. Cached blob reads.
    const roleStats = bodyRole
      ? await roleRoutingStats(c.env, requestDb(c), {
          tenantId: access.tenantId,
          projectId: workHints.projectId ?? null,
          role: bodyRole,
          ...(isArcStage(bodyAny.arcStage) ? { arcStage: bodyAny.arcStage } : {}),
        })
      : undefined;
    // Single routing path for every modality (chat + messages, VS Code Brain +
    // on-prem + SDK): an agentic tool-loop turn floors onto the paid coder backstop,
    // a plain chat keeps the general pool. Reuses the credentials resolved above so
    // any direct-Claude resolution rides the tenant subscription and BYO vendors
    // serve from the tenant's own account.
    const service = proxyOptions ? proxyForCompletion(c.env, poolAccess, body, proxyOptions) : freeCompletionProxy(c.env, body);
    // Context-fit seeding: estimate the turn's tokens so the proxy drops
    // small-window models from the first-pass seed. This is the preventive half
    // of the Brain "dies after several executions" fix — the reactive 413
    // failover still backstops, but a long transcript no longer gets SEEDED onto
    // a model it would immediately overflow.
    const estimatedTokens = estimateRequestTokens(body.messages, (body as { tools?: unknown }).tools);
    // A cost-first call (explore / utility / verify) orders the pool by expected cost;
    // only that call pays for the (cached) price-book read.
    const prices = await pricesForCall(c.env, bodyRole, bodyAny.arcStage);
    let result: Awaited<ReturnType<typeof service.complete>>;
    try {
      result = await service.complete(body, undefined, traceId, undefined, {
        estimatedTokens,
        // PRD 51 D3: a byo_pool turn rotates across the person's accounts only when they opted in.
        ...byoRotation,
        ...(roleStats ? { roleStats } : {}),
        ...(prices ? { prices } : {}),
        // Permission to cache, scoped (`cacheScope.ts`) to the caller's principal + role
        // and the project the turn is attributed to. The proxy still applies its own
        // eligibility (idempotent useCase, low temperature, no tools, not streaming).
        responseCache: freeOnly ? undefined : {
          tenantId: access.tenantId,
          projectId: workHints.projectId ?? null,
          principal: {
            userId: access.userId,
            agentHostId: access.agentHostId,
            apiKeyId: access.tenantApiKeyId,
            role: access.role,
          },
        },
      });
    } catch (error) { /* a thrown dispatch writes no usage row: give the hold back, then fail as before */
      releaseHold();
      throw error;
    }
    // An UNDISPATCHED answer (a cache hit, or the deterministic step — D7) is never
    // metered as spend (that would invent usage every rollup then sums); a cache hit is
    // only recorded as the call it saved. ONE predicate names every undispatched outcome.
    const cacheHit = isUndispatchedOutcome(result.outcome);
    // No usage row settles an undispatched answer, and a failed dispatch charges nothing:
    // either way the call's hold goes back to the wallet.
    if (cacheHit || !result.response.ok) releaseHoldInBackground(c, access.tenantId, creditHoldId);
    // An API hold is settled by the usage row even for a failed call (the row's `outcome` decides:
    // nothing charged, or the request fee for the caller's own 4xx); only a call with no row releases it.
    if (cacheHit) releaseApiHoldInBackground(c, access.tenantId, apiCall?.holdId);

    // Did the PREMIUM model the tenant selected actually serve this turn? (usage-row stamp)
    const premiumServed = premiumSelected && result.resolvedModel === pinnedModel;
    // The pool's product for a turn our pool served; the plan's for one the tenant's own account served.
    const llmProduct = servedProduct(access, poolAccess, result.byoFunded === true);

    const upstreamHeaders = await buildCompletionHeaders(c, {
      access, result, traceId, llmProduct, byoVendors,
      // With the providers this call skipped for want of a trusted host, not only the unresolved ones.
      tenantCreds: { ...tenantCreds, unresolvedReasons },
      body: body as { tools?: unknown }, caps: capResult,
    });

    const recordBrainChatModelActivity = (): void => {
      const promise = recordGatewayChatModelActivity(c.env, () => requestDb(c), {
        tenantId: access.tenantId,
        callerMetadata,
        resolvedModel: result.resolvedModel,
        resolvedVendor: result.resolvedVendor,
        byoFunded: result.byoFunded ?? false,
        hasConnectedByo: byoVendors.size > 0,
      });
      if (promise) c.executionCtx?.waitUntil?.(promise);
    };

    // The fields every usage row of this turn shares, streamed or not.
    const usageRow = {
      tenantId: access.tenantId, userId: access.userId, llmProduct,
      model: result.resolvedModel, retries: result.retries,
      metadata: callerMetadata, idempotencyKey, useCase: callerUseCase,
      tenantApiKeyId: access.tenantApiKeyId, attribution: { agentHostId: access.agentHostId, ...workHints, role: bodyRole }, traceId,
      paidOverflow: result.paidOverflow,
      byo: result.byoFunded ?? false,
      byoProvider: byoProviderStamp(result),
      premium: premiumServed,
      creditHoldId, creditRoute,
      apiCall: apiCall ? { ...apiCall, outcome: apiOutcomeOfStatus(result.response.status) } : null,
      ...readUsageRunTelemetry((name) => c.req.header(name), bodyAny),
    };
    const traceBase = {
      traceId, surface: 'chat' as const,
      tenantId: access.tenantId, userId: access.userId, agentHostId: access.agentHostId,
      tenantApiKeyId: access.tenantApiKeyId, llmProduct,
      effectivePlan: access.effectivePlan, premiumOverride: access.premiumOverride,
      result, useCase: callerUseCase, idempotencyKey,
      consumerRequestId, requestIp, origin: reqOrigin, userAgent: reqUserAgent,
      requestBody: body as unknown as Record<string, unknown>, callerMetadata,
    };

    const logCascade = (): void => {
      logCascadeFailovers(c.env, c.executionCtx, result.failovers, { tenantId: access.tenantId, requestId: traceId });
    };

    // ── Streaming ────────────────────────────────────────────────────────────
    if (body.stream && result.response.body) {
      upstreamHeaders.set('cache-control', 'no-cache');
      // A stream has no total until it closes: only what is known up front (the routed model).
      if (apiCall) for (const [name, value] of Object.entries(apiRouterHeaders(apiCall, result.resolvedModel))) upstreamHeaders.set(name, value);
      upstreamHeaders.set('connection', 'keep-alive');

      // Log any failovers that happened before this successful model
      logCascade();
      // A streamed undispatched answer (the deterministic pseudo-stream) is never metered,
      // but it is counted as served without a model — the same recorder as non-streaming.
      if (cacheHit) {
        const served = recordUndispatchedAnswer(c.env, { tenantId: access.tenantId, userId: access.userId, projectId: workHints.projectId ?? null }, result);
        if (served) c.executionCtx?.waitUntil?.(served);
      }

      // Full diagnostic trace (builder-side only), written ONCE when the stream ends
      // with the usage frame and the reassembled completion body. The same tee
      // meters the usage frame into the ledger.
      const instrumentedStream = logStreamedTrace(
        c.env, c.executionCtx,
        { ...traceBase, streamed: true, responseBody: null, errorMessage: null },
        result.response.body,
        // An undispatched stream (deterministic pseudo-stream) carries no usage and
        // spent nothing — it gets no meter at all, never a zero/guessed row.
        cacheHit
          ? undefined
          : (usage) => {
              logUsage(c.env, c.executionCtx, { ...usageRow, streamed: true, usage, surface: resolveUsageSurface(c, access) });
              recordBrainChatModelActivity();
            },
      );

      return new Response(instrumentedStream, {
        status: result.response.status,
        headers: upstreamHeaders,
      });
    }

    // ── Non-streaming ────────────────────────────────────────────────────────
    const upstream = await result.response.json() as Record<string, unknown>;

    // Log any failovers, then log usage
    logCascade();
    if (cacheHit) {
      const saving = recordUndispatchedAnswer(c.env, { tenantId: access.tenantId, userId: access.userId, projectId: workHints.projectId ?? null }, result);
      if (saving) c.executionCtx?.waitUntil?.(saving);
    } else {
      logUsage(c.env, c.executionCtx, {
        ...usageRow,
        streamed: false,
        usage: result.usage ?? EMPTY_USAGE,
        surface: resolveUsageSurface(c, access),
      });
      recordBrainChatModelActivity();
    }

    const traceErrorMessage = stampTraceIdOnError(upstream, traceId);

    // Full diagnostic trace (builder-side only).
    logTrace(c.env, c.executionCtx, {
      ...traceBase, streamed: false, usage: result.usage ?? null,
      responseBody: upstream, errorMessage: traceErrorMessage,
    });

    // What this answer settles for, in credits — the usage-row debit's own rule. A STREAM
    // has no total until it ends, so only this non-streaming path reports it.
    // An API call is charged in `api_usd`, not credits: its lines ride the `x-builderforce-charge-*` headers.
    const creditsCharged = apiCall ? 0 : await creditsChargedOfResult(c.env, {
      plan: access.effectivePlan, result, surface: resolveUsageSurface(c, access), route: creditRoute, dispatched: !cacheHit,
    });
    c.header(CREDITS_CHARGED_HEADER, String(creditsCharged));
    if (apiCall && !cacheHit) {
      const headers = await apiAnswerHeaders(c.env, { plan: access.effectivePlan, result, apiCall });
      for (const [name, value] of Object.entries(headers)) c.header(name, value);
    }
    const responseEnvelope = buildCompletionEnvelope(c, {
      upstream, access, poolAccess, result, traceId, llmProduct,
      callerUseCase, callerMetadata, caps: capResult, creditsCharged,
    });
    const responseStatus = result.response.status as 200;
    // Cache the successful body so a retry with the same Idempotency-Key REPLAYS
    // it (200) rather than getting a 409 [1232] — transparent cron retries.
    // Non-streaming 2xx only, through the shared idempotency store (TTL
    // `IDEMPOTENCY_TTL_SECONDS`). Fire-and-forget — never delays the response;
    // store-absent → the 409 guard.
    storeIdempotentResponse(c, access, gates, idempotencyKey, responseStatus, JSON.stringify(responseEnvelope));
    return c.json(responseEnvelope, responseStatus);
  };
}
