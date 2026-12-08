import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../../env';

const mocks = vi.hoisted(() => ({
  access: {
    tenantId: 7, userId: 'u1', effectivePlan: 'free', premiumOverride: false, isSuperadmin: false,
    tenantUsageOverride: null, tenantApiKeyId: null, agentHostId: null,
  } as Record<string, unknown>,
  caps: vi.fn(),
  gates: vi.fn(),
  logUsage: vi.fn(),
  anthropic: vi.fn(),
  codex: vi.fn(),
  complete: vi.fn(),
  recordUndispatched: vi.fn(),
  logTrace: vi.fn(),
  proxyFor: vi.fn(),
  proxyOptions: vi.fn(),
  idemPut: vi.fn(),
  releaseHold: vi.fn(),
  releaseApi: vi.fn(),
}));
vi.mock('./apiWalletGate', async (orig) => ({
  ...(await orig<typeof import('./apiWalletGate')>()),
  releaseApiHoldInBackground: (...a: unknown[]) => mocks.releaseApi(...a),
}));

vi.mock('./access', () => ({
  requireTenantAccess: async () => mocks.access,
  accessOrRefusal: async () => mocks.access,
  respondToAccessError: (c: { json: (b: unknown, s: number) => Response }, e: unknown) => c.json({ error: String(e) }, 401),
}));
vi.mock('./gatewayGuards', () => ({
  enforceTokenCaps: (...a: unknown[]) => mocks.caps(...a),
  resolveUsageSurface: () => 'web',
  resolveWorkHints: async () => ({}),
}));
vi.mock('./preDispatchGates', async (orig) => ({
  ...(await orig<typeof import('./preDispatchGates')>()),
  runPreDispatchGates: (...a: unknown[]) => mocks.gates(...a),
}));
vi.mock('./proxyCompletionOptions', () => ({ proxyCompletionOptions: (...a: unknown[]) => mocks.proxyOptions(...a) }));
vi.mock('./creditGate', () => ({ releaseHoldInBackground: (...a: unknown[]) => mocks.releaseHold(...a) }));
vi.mock('./chatCompletionResponse', () => ({
  CREDITS_CHARGED_HEADER: 'x-builderforce-credits-charged',
  creditsChargedOfResult: async () => 3,
}));
vi.mock('../../../application/llm/tenantProviderKeyService', () => ({
  resolveAnthropicResolution: (...a: unknown[]) => mocks.anthropic(...a),
  resolveOpenAICodexResolution: (...a: unknown[]) => mocks.codex(...a),
  resolveTenantLlmCredentials: async () => ({ vendorKeys: {} }),
  byoVendorIdsFromCredentials: () => new Set<string>(),
}));
vi.mock('../../../application/llm/gatewayCompletionProxy', async (orig) => ({
  ...(await orig<typeof import('../../../application/llm/gatewayCompletionProxy')>()),
  proxyForCompletion: (_e: unknown, _a: unknown, _b: unknown, opts: unknown) => {
    mocks.proxyFor(opts);
    return { complete: (...a: unknown[]) => mocks.complete(...a) };
  },
  tenantCanSelfFund: () => true,
}));
vi.mock('../../../application/llm/gatewayUsageLog', () => ({
  isPaidOverflowExhausted: async () => false,
  logCascadeFailovers: () => undefined,
  logFailovers: () => undefined,
  logProviderAuthAlerts: () => undefined,
  logUsage: (...a: unknown[]) => mocks.logUsage(...a),
}));
vi.mock('../../../application/llm/traceLogger', () => ({
  logTrace: (...a: unknown[]) => mocks.logTrace(...a),
  logStreamedTrace: (_e: unknown, _c: unknown, _i: unknown, source: ReadableStream<Uint8Array>) => source,
}));
vi.mock('../../../application/llm/tenantProxy', () => ({
  recordUndispatchedAnswer: (...a: unknown[]) => mocks.recordUndispatched(...a),
}));

import { mountMessagesRoutes } from './messagesRoutes';

const app = new Hono<HonoEnv>();
mountMessagesRoutes(app);
const execCtx = { waitUntil: () => undefined, passThroughOnException: () => undefined };
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }, { OPENROUTER_API_KEY: 'k' }, execCtx as never);

const creditPolicy = { plan: 'pro', balance: 40, unmetered: false, paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false };
const passedGates = { premiumSelected: false, pinnedModel: '', caps: {}, creditPolicy, creditHoldId: 'hold-1', idempotencyStore: { get: async () => null, put: (...a: unknown[]) => mocks.idemPut(...a) }, idempotencyFingerprint: 'f' };
const byoAuth = { auth: { mode: 'api_key', key: 'sk-ant' } };
const enc = new TextEncoder();
const anthropicBody = { model: 'claude-sonnet-5', max_tokens: 100_000, messages: [{ role: 'user', content: 'hi' }] };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.caps.mockResolvedValue({ dailyUsed: 0 });
  mocks.gates.mockResolvedValue(passedGates);
  mocks.anthropic.mockResolvedValue({ auth: null });
  mocks.codex.mockResolvedValue({ auth: { accessToken: 't', accountId: 'a' } });
  mocks.proxyOptions.mockResolvedValue({ openaiCodexAuth: 'codex-auth', xaiOAuthToken: 'xai-token', byoRouting: { byoVendorPriority: ['kimi'] } });
  mocks.idemPut.mockResolvedValue(undefined);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('POST /v1/responses', () => {
  it('regression: writes a usage row for the answered call (it wrote none)', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ usage: { input_tokens: 12, output_tokens: 3 } }), {
      status: 200, headers: { 'content-type': 'application/json' },
    }));
    const res = await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi' });
    expect(res.status).toBe(200);
    expect(mocks.logUsage).toHaveBeenCalledTimes(1);
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({
      tenantId: 7, model: 'gpt-5-codex', byo: true, streamed: false,
      usage: { promptTokens: 12, completionTokens: 3, totalTokens: 15 },
    });
  });

  it('regression: is refused over the token cap BEFORE anything is sent upstream (402, not 429)', async () => {
    mocks.caps.mockResolvedValue({ blocked: new Response(JSON.stringify({ code: 'daily_token_limit_reached' }), { status: 402 }) });
    const res = await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi' });
    expect(res.status).toBe(402);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.logUsage).not.toHaveBeenCalled();
  });

  it('meters a streamed answer from its response.completed frame', async () => {
    const sse = `data: ${JSON.stringify({ type: 'response.completed', response: { usage: { input_tokens: 5, output_tokens: 2 } } })}\n\n`;
    fetchMock.mockResolvedValue(new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const res = await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi', stream: true });
    await res.text();
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ streamed: true, usage: { promptTokens: 5, completionTokens: 2 } });
  });
});

describe('POST /v1/responses — an API key (the api_usd wallet funds the call)', () => {
  const apiCall = { keyId: 'k1', requestNumber: 4, holdId: 'api-hold', baselineModel: null };
  const apiKey = { keyId: 'k1', defaultBaseline: null, monthlyBudgetCents: null, rpm: null };
  beforeEach(() => { mocks.access.apiKey = apiKey; mocks.gates.mockResolvedValue({ ...passedGates, apiCall }); });
  afterEach(() => { delete mocks.access.apiKey; });

  it('regression: runs the SAME shared gate pipeline (not the token caps) on the OpenAI-shaped body, as BYO', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ usage: { input_tokens: 12, output_tokens: 3 } }), { status: 200 }));
    await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi', max_output_tokens: 50 });
    expect(mocks.caps).not.toHaveBeenCalled();
    const [, , gateBody, opts] = mocks.gates.mock.calls[0]!;
    expect(gateBody).toMatchObject({ model: 'gpt-5-codex', max_tokens: 50, messages: [{ role: 'user', content: 'hi' }] });
    expect((opts as { byoVendors: Set<string> }).byoVendors.size).toBe(1);
  });

  it('regression: the usage row carries the API call so the debit settles the hold', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ usage: { input_tokens: 12, output_tokens: 3 } }), { status: 200 }));
    await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi' });
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ byo: true, apiCall: { ...apiCall, outcome: 'ok' } });
    expect(mocks.releaseApi).not.toHaveBeenCalled();
  });

  it('regression: a refusal from the wallet gate is returned before anything is sent upstream', async () => {
    mocks.gates.mockResolvedValue({ blocked: new Response(JSON.stringify({ code: 'api_balance_exhausted' }), { status: 402 }) });
    const res = await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi' });
    expect(res.status).toBe(402);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('regression: an upstream failure gives the hold back (no usage row will settle it)', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));
    await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi' });
    expect(mocks.releaseApi).toHaveBeenCalledWith(expect.anything(), 7, 'api-hold');
    expect(mocks.logUsage).not.toHaveBeenCalled();
  });

  it('regression: a thrown dispatch gives the hold back and rethrows', async () => {
    fetchMock.mockRejectedValue(new Error('network'));
    const res = await post('/v1/responses', { model: 'gpt-5-codex', input: 'hi' });
    expect(res.status).toBe(500);
    expect(mocks.releaseApi).toHaveBeenCalledWith(expect.anything(), 7, 'api-hold');
  });
});

describe('POST /v1/messages', () => {
  it('regression: runs the shared gates on the OpenAI-shaped body, carrying the caller\'s strict flag', async () => {
    mocks.complete.mockResolvedValue(undispatchedResult());
    await post('/v1/messages', { ...anthropicBody, strict: true });
    expect(mocks.gates).toHaveBeenCalledTimes(1);
    const [, , gateBody] = mocks.gates.mock.calls[0]!;
    expect(gateBody).toMatchObject({ model: 'claude-sonnet-5', max_tokens: 100_000, strict: true });
  });

  it('regression: a gate refusal (strict pin / premium / caps / replay) comes back in Anthropic\'s error shape', async () => {
    mocks.gates.mockResolvedValue({ blocked: new Response(JSON.stringify({ error: 'Premium models require a card', code: 'premium_model_requires_card' }), { status: 402 }) });
    const res = await post('/v1/messages', anthropicBody);
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({
      type: 'error',
      error: { type: 'permission_error', message: 'Premium models require a card', code: 'premium_model_requires_card' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('regression: rejects a malformed Idempotency-Key before dispatch, in Anthropic\'s error shape', async () => {
    const res = await post('/v1/messages', anthropicBody, { 'idempotency-key': 'has space' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ type: 'error', error: { type: 'invalid_request_error', code: 'idempotency_key_invalid' } });
    expect(mocks.gates).not.toHaveBeenCalled();
  });

  it('regression: an invalid JSON body is an Anthropic-shaped 400', async () => {
    const res = await app.request('/v1/messages', { method: 'POST', body: '{nope' }, {}, execCtx as never);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ type: 'error', error: { type: 'invalid_request_error' } });
  });

  it('regression: the clamped max_tokens reaches the BYO passthrough body', async () => {
    mocks.anthropic.mockResolvedValue(byoAuth);
    mocks.gates.mockImplementation(async (_c, _a, body: { max_tokens: number }) => { body.max_tokens = 4096; return passedGates; });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 }));
    await post('/v1/messages', anthropicBody);
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as { body: string }).body) as { max_tokens: number };
    expect(sent.max_tokens).toBe(4096);
  });

  it('regression: an undispatched answer (cache hit / deterministic) is never metered as spend', async () => {
    mocks.complete.mockResolvedValue(undispatchedResult());
    const res = await post('/v1/messages', anthropicBody);
    expect(res.status).toBe(200);
    expect(mocks.logUsage).not.toHaveBeenCalled();
    expect(mocks.recordUndispatched).toHaveBeenCalledTimes(1);
  });

  it('regression: the BYO stream meter forwards the first chunk before the upstream stream ends', async () => {
    mocks.anthropic.mockResolvedValue(byoAuth);
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const upstream = new ReadableStream<Uint8Array>({ start(c) { controller = c; } });
    fetchMock.mockResolvedValue(new Response(upstream, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const res = await post('/v1/messages', { ...anthropicBody, stream: true });
    const reader = res.body!.getReader();

    controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 9 } } })}\n\n`));
    expect((await reader.read()).done).toBe(false); // arrived while the upstream is still open
    expect(mocks.logUsage).not.toHaveBeenCalled();

    controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: 'message_delta', usage: { output_tokens: 4 } })}\n\n`));
    controller.close();
    while (!(await reader.read()).done) { /* drain */ }
    expect(mocks.logUsage).toHaveBeenCalledTimes(1);
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ streamed: true, byo: true, usage: { completionTokens: 4, promptTokens: 9 } });
  });
});

describe('POST /v1/messages — parity follow-ups', () => {
  it('regression: the pool path hands proxyForCompletion the SAME options chat builds (codex, xAI, byo routing)', async () => {
    mocks.complete.mockResolvedValue(undispatchedResult());
    await post('/v1/messages', anthropicBody);
    expect(mocks.proxyOptions).toHaveBeenCalledTimes(1);
    expect(mocks.proxyFor).toHaveBeenCalledWith({ openaiCodexAuth: 'codex-auth', xaiOAuthToken: 'xai-token', byoRouting: { byoVendorPriority: ['kimi'] } });
  });

  it('regression: a BYO passthrough writes an llm_traces row, linked to its usage row', async () => {
    mocks.anthropic.mockResolvedValue(byoAuth);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ usage: { input_tokens: 2, output_tokens: 3 } }), { status: 200 }));
    await post('/v1/messages', anthropicBody);
    expect(mocks.logTrace).toHaveBeenCalledTimes(1);
    const trace = mocks.logTrace.mock.calls[0]![2] as { traceId: string; surface: string; streamed: boolean; result: { resolvedVendor: string; status: number } };
    expect(trace).toMatchObject({ surface: 'agent', streamed: false, result: { resolvedVendor: 'anthropic', status: 200 } });
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ traceId: trace.traceId });
  });

  it('regression: a streamed BYO passthrough is traced once the stream ends, with its metered usage', async () => {
    mocks.anthropic.mockResolvedValue(byoAuth);
    const sse = `data: ${JSON.stringify({ type: 'message_delta', usage: { output_tokens: 6 } })}\n\n`;
    fetchMock.mockResolvedValue(new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const res = await post('/v1/messages', { ...anthropicBody, stream: true });
    expect(mocks.logTrace).not.toHaveBeenCalled();
    await res.text();
    expect(mocks.logTrace.mock.calls[0]![2]).toMatchObject({ streamed: true, usage: { completionTokens: 6 } });
  });

  it('regression: a non-streaming answer is stored for Idempotency-Key replay (BYO and pool); a streamed one is not', async () => {
    mocks.anthropic.mockResolvedValue(byoAuth);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 'msg_1', usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 }));
    await post('/v1/messages', anthropicBody, { 'idempotency-key': 'k1' });
    expect(mocks.idemPut).toHaveBeenCalledWith(7, 'k1', expect.objectContaining({ status: 200, fingerprint: 'f', contentType: 'application/json' }));

    mocks.idemPut.mockClear();
    mocks.anthropic.mockResolvedValue({ auth: null });
    mocks.complete.mockResolvedValue(undispatchedResult());
    await post('/v1/messages', anthropicBody, { 'idempotency-key': 'k2' });
    expect(mocks.idemPut).toHaveBeenCalledWith(7, 'k2', expect.objectContaining({ status: 200 }));

    mocks.idemPut.mockClear();
    mocks.anthropic.mockResolvedValue(byoAuth);
    fetchMock.mockResolvedValue(new Response('data: {}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    await (await post('/v1/messages', { ...anthropicBody, stream: true }, { 'idempotency-key': 'k3' })).text();
    expect(mocks.idemPut).not.toHaveBeenCalled();
  });

  it('regression: the translator is the ONE meter on the streamed pool path — one usage row, from its own mapping', async () => {
    const sse = [
      { choices: [{ delta: { content: 'hi' } }] },
      { choices: [], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } },
    ].map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') + 'data: [DONE]\n\n';
    mocks.complete.mockResolvedValue({
      response: new Response(sse, { status: 200 }), outcome: 'success', resolvedModel: 'pool-model', resolvedVendor: 'openrouter',
      retries: 0, failovers: [],
    });
    await (await post('/v1/messages', { ...anthropicBody, stream: true })).text();
    expect(mocks.logUsage).toHaveBeenCalledTimes(1);
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ streamed: true, usage: { promptTokens: 3, completionTokens: 2, totalTokens: 5 } });
  });
});

describe('POST /v1/messages — credit hold and creditsCharged', () => {
  const okResult = () => ({
    response: new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }] }), { status: 200 }),
    outcome: 'success', resolvedModel: 'pool-model', resolvedVendor: 'openrouter', retries: 0, failovers: [],
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  });

  it('regression: a failed dispatch releases the call\'s hold', async () => {
    mocks.complete.mockResolvedValue({ ...okResult(), response: new Response(JSON.stringify({ error: 'boom' }), { status: 502 }) });
    const res = await post('/v1/messages', anthropicBody);
    expect(res.status).toBe(502);
    expect(mocks.releaseHold).toHaveBeenCalledTimes(1);
    expect(mocks.releaseHold.mock.calls[0]![2]).toBe('hold-1');
  });

  it('regression: a THROWN dispatch releases the hold and still throws', async () => {
    mocks.complete.mockRejectedValue(new Error('dispatch exploded'));
    const res = await post('/v1/messages', anthropicBody);
    expect(res.status).toBe(500);
    expect(mocks.releaseHold).toHaveBeenCalledTimes(1);
  });

  it('an undispatched answer releases the hold (no usage row will settle it)', async () => {
    mocks.complete.mockResolvedValue(undispatchedResult());
    await post('/v1/messages', anthropicBody);
    expect(mocks.releaseHold).toHaveBeenCalledTimes(1);
  });

  it('a served answer keeps its hold for the usage-row debit to settle, and the row carries the hold id', async () => {
    mocks.complete.mockResolvedValue(okResult());
    const res = await post('/v1/messages', anthropicBody);
    expect(res.status).toBe(200);
    expect(mocks.releaseHold).not.toHaveBeenCalled();
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({
      creditHoldId: 'hold-1', creditRoute: { freeRoute: false, unmetered: false },
    });
  });

  it('a non-streaming answer reports creditsCharged in its header; a streamed one does not', async () => {
    mocks.complete.mockResolvedValue(okResult());
    const res = await post('/v1/messages', anthropicBody);
    expect(res.headers.get('x-builderforce-credits-charged')).toBe('3');

    const sse = `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\ndata: [DONE]\n\n`;
    mocks.complete.mockResolvedValue({ ...okResult(), response: new Response(sse, { status: 200 }) });
    const streamed = await post('/v1/messages', { ...anthropicBody, stream: true });
    await streamed.text();
    expect(streamed.headers.get('x-builderforce-credits-charged')).toBeNull();
  });

  it('an Auto (free-tier) route is stamped on the usage row so the debit charges nothing for it', async () => {
    mocks.gates.mockResolvedValue({ ...passedGates, creditHoldId: null, creditPolicy: { ...creditPolicy, plan: 'free', paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true } });
    mocks.complete.mockResolvedValue(okResult());
    await post('/v1/messages', anthropicBody);
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ creditHoldId: null, creditRoute: { freeRoute: true } });
  });
});

function undispatchedResult() {
  return {
    response: new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }] }), { status: 200 }),
    outcome: 'response_cache_hit', resolvedModel: 'pool-model', resolvedVendor: 'openrouter', retries: 0,
    failovers: [], usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  };
}
