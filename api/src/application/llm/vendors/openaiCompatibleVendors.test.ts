import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAllVendorIds,
  getModule,
  vendorForModel,
  parseVendorPrefix,
  autoRoutableModelsByTier,
  dispatchVendor,
  dispatchVendorStream,
} from './registry';
import { CAPACITY_LIMIT_MARKER, VendorRetryableError, type UpstreamDiagnostic, type VendorEnv } from './types';
import { createOpenAICompatibleVendor } from './openaiCompatible';
import { KIMI_CODE_API_BASE_URL } from '@builderforce/kimi-oauth';
import {
  openAICompatibleModules,
  openAICompatibleModulesById,
  OPENAI_COMPATIBLE_VENDOR_KEYS,
  passthroughVendorKeys,
} from './openaiCompatibleVendors';
import { BYO_FRONTIER_CODERS } from '../modelPool';
import { passthroughEgress } from './__fixtures__/localEgress';

// ---------------------------------------------------------------------------
// "30+ model providers" must be LITERALLY TRUE at the gateway: the vendor
// registry has to carry ≥30 real, wired vendor modules — and each new
// OpenAI-compatible vendor must build a correct request (Bearer auth + its own
// base URL) and route through the SAME dispatch machinery as the original seven.
// ---------------------------------------------------------------------------

const originalFetch = globalThis.fetch;
afterEach(() => {
  (globalThis as { fetch: typeof fetch }).fetch = originalFetch;
});

describe('vendor registry — "30+ providers" claim', () => {
  it('registers at least 30 wired vendors', () => {
    const ids = getAllVendorIds();
    expect(ids.length).toBeGreaterThanOrEqual(30);
    // No duplicates — every id is distinct.
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every factory vendor is a real module (key reader + catalog + call, no throwing placeholder)', () => {
    for (const mod of openAICompatibleModules) {
      expect(typeof mod.apiKeyFrom).toBe('function');
      expect(typeof mod.call).toBe('function');
      expect(typeof mod.tierFor).toBe('function');
      // Each has a non-empty curated default catalog of real model ids.
      expect(mod.catalog.length).toBeGreaterThan(0);
      // Explicit-pin-only: never silently auto-selected into FREE/PRO pools.
      expect(mod.autoRoute).toBe(false);
    }
  });

  it('a bound key makes the vendor key-bound; an unbound one does not', () => {
    const groq = getModule('groq');
    expect(groq.apiKeyFrom({ GROQ_API_KEY: 'gsk_test' } as VendorEnv)).toBe('gsk_test');
    expect(groq.apiKeyFrom({} as VendorEnv)).toBeNull();
  });
});

describe('explicit direct/<vendor>/<id> prefix routing reaches the new vendors', () => {
  it('routes a groq pin to the groq vendor', () => {
    expect(parseVendorPrefix('direct/groq/llama-3.3-70b-versatile')).toEqual({
      vendor: 'groq',
      modelId: 'llama-3.3-70b-versatile',
    });
    expect(vendorForModel('direct/groq/llama-3.3-70b-versatile')).toBe('groq');
  });

  it('routes a deepseek and an openai pin to their vendors', () => {
    expect(vendorForModel('direct/deepseek/deepseek-chat')).toBe('deepseek');
    expect(vendorForModel('direct/openai/gpt-4o')).toBe('openai');
  });

  it('routes a cohere pin to Cohere\'s OpenAI-compatible endpoint', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: typeof input === 'string' ? input : input.toString(), init: init ?? {} });
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    expect(vendorForModel('direct/cohere/command-a-03-2025')).toBe('cohere');
    const result = await dispatchVendor({
      env: { COHERE_API_KEY: 'cohere-secret' } as VendorEnv,
      modelChain: ['direct/cohere/command-a-03-2025'],
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(result.vendorUsed).toBe('cohere');
    expect(calls[0]!.url).toBe('https://api.cohere.com/compatibility/v1/chat/completions');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer cohere-secret');
  });

  it('does NOT hijack OpenRouter <org>/<slug> ids (no bare-prefix collision)', () => {
    // These are OpenRouter model ids that share an org name with a direct vendor —
    // they must still resolve to OpenRouter, never the direct vendor.
    expect(vendorForModel('openai/gpt-oss-120b:free')).toBe('openrouter');
    expect(vendorForModel('mistralai/mistral-7b')).toBe('openrouter');
    expect(vendorForModel('deepseek/deepseek-v4-flash')).toBe('openrouter');
  });

  it('the new vendors stay OUT of the auto-selected FREE/PRO pools', () => {
    expect(getModule('groq').autoRoute).toBe(false);
    expect(getModule('deepseek').autoRoute).toBe(false);
    // No factory-vendor model id leaks into the auto-routable pools.
    const autoIds = new Set(autoRoutableModelsByTier('FREE', 'STANDARD', 'PREMIUM', 'ULTRA'));
    for (const mod of openAICompatibleModules) {
      for (const entry of mod.catalog) {
        expect(autoIds.has(entry.id)).toBe(false);
      }
    }
  });
});

describe('a factory vendor builds a correct OpenAI-compatible request', () => {
  it('records HTTP 410 for a retired model and advances to the next candidate', async () => {
    // Two live NIM catalog ids — derived, so a catalog/snapshot refresh cannot strand the test.
    const [retired, next] = getModule('nvidia').catalog.map((entry) => entry.id);
    const calledModels: string[] = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (_input: string | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as { model: string };
      calledModels.push(request.model);
      if (request.model === retired) {
        return new Response(JSON.stringify({ detail: 'model has reached end of life' }), {
          status: 410,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const result = await dispatchVendor({
      env: { NVIDIA_API_KEY: 'nvapi-test' } as VendorEnv,
      modelChain: [retired!, next!],
      messages: [{ role: 'user', content: 'hi' }],
    });

    expect(calledModels).toEqual([retired!, next!]);
    expect(result.modelUsed).toBe(next!);
    expect(result.attempts).toEqual([
      expect.objectContaining({
        model: retired!,
        vendor: 'nvidia',
        status: 410,
        kind: 'client_error',
      }),
    ]);
  });

  it('routes Kimi Code subscription keys to the Kimi Code API, not the Moonshot Open Platform', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: typeof input === 'string' ? input : input.toString(), init: init ?? {} });
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const result = await dispatchVendor({
      env: { KIMI_CODE_API_KEY: 'sk-kimi-code' } as VendorEnv,
      modelChain: ['direct/kimi-code/kimi-for-coding'],
      messages: [{ role: 'user', content: 'hi' }],
      // Kimi only dispatches when a runtime is online — this test is about the request
      // it builds, so it says so rather than asserting against a skipped candidate.
      egress: passthroughEgress,
    });

    expect(result.vendorUsed).toBe('kimi-code');
    expect(calls.map((call) => call.url)).toEqual([`${KIMI_CODE_API_BASE_URL}/chat/completions`]);
    expect((calls[0]!.init.headers as Record<string, string>)['User-Agent']).toBe('Builderforce.ai');
  });

  it('classifies Kimi Code HTTP 403 usage exhaustion as capacity, not rejected access', async () => {
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: "You've reached your usage limit for this billing cycle." } }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    )) as unknown as typeof fetch;

    let thrown: unknown;
    try {
      await getModule('kimi-code').call({
        apiKey: 'sk-kimi-code',
        model: 'kimi-for-coding',
        messages: [{ role: 'user', content: 'hi' }],
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(VendorRetryableError);
    expect((thrown as VendorRetryableError).status).toBe(429);
    expect((thrown as VendorRetryableError).message).toContain(CAPACITY_LIMIT_MARKER);
    expect((thrown as VendorRetryableError).message).toContain('upstream 403');
  });

  it('leads the Moonshot catalog with a current model, not a retired moonshot-v1-* id', () => {
    const ids = getModule('moonshot').catalog.map((entry) => entry.id);
    // The credential health probe dispatches the FIRST catalog entry, so a retired
    // id here reads back as "your key is broken" on a perfectly good account.
    expect(ids[0]).toBe('kimi-k3.1-pro');
    expect(ids.some((id) => id.startsWith('moonshot-v1-'))).toBe(false);
  });

  it('keeps Kimi Code\'s plan-gated K3 out of the default lead but recognised as a coder', () => {
    const mod = getModule('kimi-code');
    // The probe and the default lead stay on the all-members model: a lower-tier account
    // answers K3 with a refusal the cascade would read as a broken credential.
    expect(mod.catalog[0]!.id).toBe('kimi-for-coding');
    expect(mod.flagships?.agentic).toBe('direct/kimi-code/kimi-for-coding');
    expect(mod.flagships?.gatedCoders).toEqual(['direct/kimi-code/k3.1-pro', 'direct/kimi-code/k3.1-pro-highspeed']);
    expect(mod.tierFor('k3.1-pro')).toBe('PREMIUM');
  });

  it('every direct/<vendor>/ BYO flagship names a model that vendor actually carries', () => {
    // A BYO flagship LEADS auto-select on the tenant's own key. When it drifts off
    // the catalog — as `direct/moonshot/kimi-k2-0711-preview` had — the connected
    // account routes to a dead id and the probe blames the credential.
    const drifted = BYO_FRONTIER_CODERS
      .map((ref) => parseVendorPrefix(ref))
      .filter((parsed) => parsed !== null)
      .filter(({ vendor, modelId }) =>
        vendor in openAICompatibleModulesById
        && !openAICompatibleModulesById[vendor]!.catalog.some((entry) => entry.id === modelId));
    expect(drifted).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Moonshot runs two independent Open Platforms — api.moonshot.ai (international)
// and api.moonshot.cn (China) — whose keys are NOT interchangeable, and a key
// carries no marker for which issued it. Pinning one host silently 401s the other
// platform's tenants, which is exactly how "connect a Moonshot key instead"
// became a second dead end for anyone told to leave Kimi Code behind.
// ---------------------------------------------------------------------------
describe('Moonshot regional host resolution', () => {
  /** Record every URL a call reaches, answering each host per `respond`. */
  function stubHosts(respond: (url: string) => Response): string[] {
    const urls: string[] = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (input: string | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      urls.push(url);
      return respond(url);
    }) as unknown as typeof fetch;
    return urls;
  }

  const ok = () => new Response(
    JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
  const rejected = () => new Response(
    JSON.stringify({ error: { message: 'Invalid Authentication', type: 'invalid_authentication_error' } }),
    { status: 401, headers: { 'content-type': 'application/json' } },
  );

  const call = (apiKey: string) => getModule('moonshot').call({
    apiKey, model: 'kimi-k2.5', messages: [{ role: 'user', content: 'hi' }],
  });

  const INTL = 'https://api.moonshot.ai/v1/chat/completions';
  const CN = 'https://api.moonshot.cn/v1/chat/completions';

  it('sends an international key to api.moonshot.ai and never touches the China host', async () => {
    const urls = stubHosts(ok);
    await call('sk-intl-happy');
    expect(urls).toEqual([INTL]);
  });

  it('falls back to api.moonshot.cn when the international host rejects the credential', async () => {
    const urls = stubHosts((url) => (url === INTL ? rejected() : ok()));
    await call('sk-cn-first-use');
    expect(urls).toEqual([INTL, CN]);
  });

  it('remembers the resolved host, so the next call on that key costs no wasted rejection', async () => {
    stubHosts((url) => (url === INTL ? rejected() : ok()));
    await call('sk-cn-remembered');

    const second = stubHosts((url) => (url === INTL ? rejected() : ok()));
    await call('sk-cn-remembered');
    expect(second).toEqual([CN]);
  });

  it('does NOT cross to the sibling host on a transient failure', async () => {
    // A 429 is the upstream having a bad minute. Re-sending it to a platform the key
    // does not belong to spends the tenant's money to learn nothing.
    const urls = stubHosts(() => new Response('rate limited', { status: 429 }));
    await expect(call('sk-transient')).rejects.toBeInstanceOf(VendorRetryableError);
    expect(urls).toEqual([INTL]);
  });

  it('reports the INTERNATIONAL host\'s rejection when both platforms refuse the key', async () => {
    const urls = stubHosts(rejected);
    let thrown: unknown;
    try { await call('sk-dead-everywhere'); } catch (error) { thrown = error; }

    expect(urls).toEqual([INTL, CN]);
    // The operator connected an Open Platform key; an error naming the China host
    // would send them to fix an account they never meant to use.
    expect(thrown).toBeInstanceOf(VendorRetryableError);
    expect((thrown as VendorRetryableError).status).toBe(401);
  });

  it('falls back to the Qwen Token Plan host when dashscope-intl rejects the credential', async () => {
    // A Token Plan key is not valid on Model Studio pay-as-you-go: sent there alone it
    // was a flat 401 and the connected Qwen account never ran.
    const PAYG = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions';
    const TOKEN_PLAN = 'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions';
    const CODING = 'https://coding-intl.dashscope.aliyuncs.com/v1/chat/completions';
    const urls = stubHosts((url) => (url === PAYG ? rejected() : ok()));
    await getModule('qwen').call({
      apiKey: 'sk-token-plan', model: 'qwen3.7-plus', messages: [{ role: 'user', content: 'hi' }],
    });
    expect(urls).toEqual([PAYG, TOKEN_PLAN]);

    // A Coding Plan key is rejected by BOTH dashscope pay-as-you-go and the Token Plan,
    // so the fallback walks on to the Coding Plan host.
    const urls2 = stubHosts((url) => (url === CODING ? ok() : rejected()));
    await getModule('qwen').call({
      apiKey: 'sk-coding-plan', model: 'qwen3.7-plus', messages: [{ role: 'user', content: 'hi' }],
    });
    expect(urls2).toEqual([PAYG, TOKEN_PLAN, CODING]);
  });

  it('leads the Qwen catalog with an id every platform serves', () => {
    // The health probe dispatches the FIRST entry; it must exist on pay-as-you-go, the
    // Token Plan, AND the Coding Plan (which only serves qwen3.5/3.6/3.7-plus among Qwen).
    expect(getModule('qwen').catalog[0]!.id).toBe('qwen3.7-plus');
  });

  it('a single-host vendor makes exactly one attempt on an auth rejection', async () => {
    const urls = stubHosts(rejected);
    await expect(getModule('deepseek').call({
      apiKey: 'sk-deepseek-dead', model: 'deepseek-chat', messages: [{ role: 'user', content: 'hi' }],
    })).rejects.toBeInstanceOf(VendorRetryableError);
    expect(urls).toEqual(['https://api.deepseek.com/v1/chat/completions']);
  });
});

// ---------------------------------------------------------------------------
// A failed upstream call has to leave behind something an operator can SEND the
// provider. "Kimi refused us" and "Kimi's CDN refused us before reading the key"
// demand opposite responses and are indistinguishable in an error message, so the
// transport records the endpoint, the provider's own correlation headers, and
// whether the body was an edge block page — redacted, per the submission checklist
// in docs/partnerships/kimi-code-hosted-integration-request.md.
// ---------------------------------------------------------------------------
describe('Qwen model listing (GET /models on the tenant key)', () => {
  const PAYG_MODELS = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models';
  const PLAN_MODELS = 'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/models';
  const PLAN_CHAT = 'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions';
  const json = { 'content-type': 'application/json' };

  afterEach(() => { vi.unstubAllGlobals(); });

  function stubFetch(respond: (url: string) => Response): string[] {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      urls.push(url);
      return respond(url);
    }));
    return urls;
  }
  const rejected = () => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided.' } }), { status: 401, headers: json });
  const listing = () => new Response(JSON.stringify({ object: 'list', data: [{ id: 'qwen3.8-max' }, { id: 'deepseek-v4-flash' }, { id: '' }] }), { status: 200, headers: json });
  const chatOk = () => new Response(JSON.stringify({
    id: 'c1',
    choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }), { status: 200, headers: json });

  it('lists a Token Plan key from the plan host after the pay-as-you-go host rejects it', async () => {
    const urls = stubFetch((url) => (url.startsWith('https://dashscope-intl') ? rejected() : listing()));
    await expect(getModule('qwen').listModels!('sk-sp-list-only')).resolves.toEqual(['qwen3.8-max', 'deepseek-v4-flash']);
    expect(urls).toEqual([PAYG_MODELS, PLAN_MODELS]);
  });

  it('remembers the key\'s PLATFORM, so the next chat call goes straight to that host\'s chat path', async () => {
    // The memo used to hold whichever URL won. A listing that learned "this key is a Token
    // Plan key" would then have sent the next CHAT call to the /models path.
    const urls = stubFetch((url) => (url.startsWith('https://dashscope-intl')
      ? rejected()
      : url.endsWith('/models') ? listing() : chatOk()));
    await getModule('qwen').listModels!('sk-sp-list-then-chat');
    urls.length = 0;
    await getModule('qwen').call({ apiKey: 'sk-sp-list-then-chat', model: 'qwen3.8-max', messages: [{ role: 'user', content: 'hi' }] });
    expect(urls).toEqual([PLAN_CHAT]);
  });

  it('only a vendor that declares the route can list', () => {
    expect(getModule('qwen').listModels).toBeTypeOf('function');
    expect(getModule('deepseek').listModels).toBeUndefined();
  });
});

describe('upstream diagnostic capture', () => {
  function stubResponse(status: number, body: string, headers: Record<string, string>) {
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async () =>
      new Response(body, { status, headers })) as unknown as typeof fetch;
  }

  const callKimi = () => getModule('kimi-code').call({
    apiKey: 'sk-kimi-code', model: 'kimi-for-coding', messages: [{ role: 'user', content: 'hi' }],
  });

  async function diagnosticFrom(call: () => Promise<unknown>) {
    try { await call(); } catch (error) {
      return (error as VendorRetryableError & { diagnostic?: UpstreamDiagnostic }).diagnostic;
    }
    throw new Error('expected the call to reject');
  }

  it('flags an HTML 403 as an EDGE block and keeps the provider\'s correlation headers', async () => {
    stubResponse(403, '<!doctype html><html><body>Forbidden</body></html>', {
      'content-type': 'text/html',
      'cf-ray': '9a1b2c3d4e5f6789-LHR',
      server: 'cloudflare',
      date: 'Sat, 02 Aug 2026 10:00:00 GMT',
    });

    const diagnostic = await diagnosticFrom(callKimi);
    expect(diagnostic).toMatchObject({
      endpoint: `${KIMI_CODE_API_BASE_URL}/chat/completions`,
      status: 403,
      // The load-bearing bit: the API never saw the key, so this is not a credential problem.
      edgeBlocked: true,
    });
    expect(diagnostic!.headers['cf-ray']).toBe('9a1b2c3d4e5f6789-LHR');
    expect(diagnostic!.headers['server']).toBe('cloudflare');
  });

  it('does NOT flag a JSON credential rejection as an edge block', async () => {
    stubResponse(401, JSON.stringify({ error: { message: 'Invalid Authentication' } }), {
      'content-type': 'application/json',
      'x-request-id': 'req_abc123',
    });

    const diagnostic = await diagnosticFrom(callKimi);
    expect(diagnostic).toMatchObject({ status: 401, edgeBlocked: false });
    expect(diagnostic!.headers['x-request-id']).toBe('req_abc123');
  });

  // The Qwen Token Plan trace that motivated this: a 429 with a text/plain body and the
  // same correlation headers a gateway throttle would carry. Without the provider's own
  // words the trace could not say which refusal it was.
  it('keeps the provider\'s own message — the envelope\'s, or a plain-text body verbatim', async () => {
    stubResponse(429, 'Allocated quota exceeded,\n please try again later.', { 'content-type': 'text/plain' });
    expect(await diagnosticFrom(callKimi)).toMatchObject({
      status: 429, edgeBlocked: false, providerMessage: 'Allocated quota exceeded, please try again later.',
    });

    stubResponse(401, JSON.stringify({ error: { message: 'Invalid Authentication', type: 'invalid_request_error' } }), {});
    expect((await diagnosticFrom(callKimi))!.providerMessage).toBe('Invalid Authentication');

    // An HTML edge page is already `edgeBlocked`; its markup is not a message.
    stubResponse(403, '<!doctype html><html><body>Forbidden</body></html>', {});
    expect((await diagnosticFrom(callKimi))!.providerMessage).toBeUndefined();
  });

  it('masks anything credential-shaped in the provider message', async () => {
    // Assembled at runtime so no token shape appears in the file text (push protection).
    const reflected = 'q7'.repeat(20);
    stubResponse(401, JSON.stringify({ error: { message: `Key ${reflected} rejected; header Bear` + `er ${reflected}` } }), {});
    const message = (await diagnosticFrom(callKimi))!.providerMessage!;
    expect(message).not.toContain(reflected);
    expect(message).toContain('[redacted]');
  });

  it('keeps snake_case error codes, which are the words the message exists for', async () => {
    stubResponse(429, JSON.stringify({ error: { message: 'token_quota_exceeded_for_this_model_window' } }), {});
    expect((await diagnosticFrom(callKimi))!.providerMessage).toBe('token_quota_exceeded_for_this_model_window');
  });

  it('carries ONLY allowlisted headers — never a cookie or a reflected credential', async () => {
    stubResponse(403, '<html></html>', {
      'cf-ray': 'ray-1',
      'set-cookie': 'session=super-secret; HttpOnly',
      authorization: 'Bearer sk-kimi-code',
      'x-internal-user-email': 'someone@example.com',
    });

    const diagnostic = await diagnosticFrom(callKimi);
    // An operator pastes this into a third party's ticket system; an allowlist is the
    // only thing standing between that and whatever the upstream chose to echo back.
    // (`content-type` is set by the Response constructor and IS allowlisted — it is how
    // an HTML block page is told from a JSON error envelope.)
    expect(diagnostic!.headers['cf-ray']).toBe('ray-1');
    expect(Object.keys(diagnostic!.headers).sort()).toEqual(['cf-ray', 'content-type']);
  });

  it('drops the query string from the recorded endpoint', async () => {
    // A base URL can carry a key in the query (Google's `?key=` shape); the recorded
    // endpoint must survive being pasted into a ticket regardless of the vendor.
    stubResponse(403, '<html></html>', {});
    const vendor = createOpenAICompatibleVendor({
      id: 'groq',
      baseUrl: 'https://example.test/v1/chat/completions?key=SECRET&x=1',
      apiKeyEnv: 'GROQ_API_KEY',
    });
    const diagnostic = await diagnosticFrom(() => vendor.call({
      apiKey: 'k', model: 'm', messages: [{ role: 'user', content: 'hi' }],
    }));
    expect(diagnostic!.endpoint).toBe('https://example.test/v1/chat/completions');
  });

  it('reaches the caller through the cascade as failovers[0].diagnostic', async () => {
    // The probe reads `failovers[0]`, so a diagnostic that stops at the vendor module
    // is invisible to every surface that needs it.
    stubResponse(403, '<html>blocked</html>', { 'cf-ray': 'ray-2' });
    let attempts: ReadonlyArray<{ diagnostic?: UpstreamDiagnostic }> = [];
    try {
      await dispatchVendor({
        env: { KIMI_CODE_API_KEY: 'sk-kimi-code' } as VendorEnv,
        modelChain: ['direct/kimi-code/kimi-for-coding'],
        messages: [{ role: 'user', content: 'hi' }],
        egress: passthroughEgress,
      });
    } catch (error) {
      attempts = (error as { attempts: ReadonlyArray<{ diagnostic?: UpstreamDiagnostic }> }).attempts;
    }
    expect(attempts[0]?.diagnostic).toMatchObject({ status: 403, edgeBlocked: true });
  });
});

// ---------------------------------------------------------------------------
// Local egress. Kimi Code's edge refuses the Worker itself — same request from an
// ordinary machine gets a clean JSON answer — so that vendor runs from the tenant's
// own connected runtime when one is online. The rules that matter: the transport
// reaches the vendor that declared it needs it, and reaches NO other vendor (a
// tenant's laptop must not become the route for all LLM traffic).
// ---------------------------------------------------------------------------
describe('local egress routing', () => {
  /** A stand-in runtime: records what it was asked to fetch, answers 200. */
  function recordingEgress() {
    const calls: Array<{ endpoint: string; init: RequestInit }> = [];
    const egress = vi.fn(async (endpoint: string, init: RequestInit) => {
      calls.push({ endpoint, init });
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    return { calls, egress };
  }

  beforeEach(() => {
    // Direct fetch answers 200 too, so a test failing over to it looks like success —
    // which is the point: the assertions are about WHICH path ran, not about status.
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async () => new Response(
      JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'direct' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as unknown as typeof fetch;
  });

  it('declares kimi-code as needing local egress, and no other factory vendor', () => {
    const declaring = openAICompatibleModules.filter((m) => m.requiresLocalEgress).map((m) => m.id);
    expect(declaring).toEqual(['kimi-code']);
  });

  it('routes a kimi-code call through the tenant runtime instead of the Worker', async () => {
    const { calls, egress } = recordingEgress();
    await dispatchVendor({
      env: { KIMI_CODE_API_KEY: 'sk-kimi-code' } as VendorEnv,
      modelChain: ['direct/kimi-code/kimi-for-coding'],
      messages: [{ role: 'user', content: 'hi' }],
      egress,
    });

    expect(calls.map((c) => c.endpoint)).toEqual([`${KIMI_CODE_API_BASE_URL}/chat/completions`]);
    // The credential rides the relayed request — it is the tenant's own key going to
    // the tenant's own machine, which is what makes the call a licensed personal client.
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer sk-kimi-code');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('does NOT tunnel a vendor that never asked for it', async () => {
    // A tenant connecting a runtime must not silently reroute their DeepSeek (or any
    // other) traffic through their own laptop.
    const { calls, egress } = recordingEgress();
    await dispatchVendor({
      env: { DEEPSEEK_API_KEY: 'sk-deepseek' } as VendorEnv,
      modelChain: ['direct/deepseek/deepseek-chat'],
      messages: [{ role: 'user', content: 'hi' }],
      egress,
    });

    expect(calls).toEqual([]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('SKIPS the vendor when no runtime is online instead of calling the Worker egress', async () => {
    // The direct path is never "some other tenant's network" — this registry only runs
    // in the Worker, which is precisely the egress Kimi's edge refuses. So the call is
    // not a gamble worth taking: it costs a subrequest and returns a 403 that classifies
    // as `not_entitled`, painting a VALID account red and mailing its owners.
    let thrown: unknown;
    try {
      await dispatchVendor({
        env: { KIMI_CODE_API_KEY: 'sk-kimi-code' } as VendorEnv,
        modelChain: ['direct/kimi-code/kimi-for-coding'],
        messages: [{ role: 'user', content: 'hi' }],
      });
    } catch (error) { thrown = error; }

    expect(globalThis.fetch).not.toHaveBeenCalled();
    const err = thrown as { attempts: ReadonlyArray<unknown>; skippedNoEgress: ReadonlyArray<string>; message: string };
    // No ATTEMPT was recorded, so nothing downstream can read a 403 off this cascade.
    expect(err.attempts).toEqual([]);
    expect(err.skippedNoEgress).toEqual(['kimi-code:direct/kimi-code/kimi-for-coding']);
    expect(err.message).toContain('skipped no-local-egress');
  });

  it('still reaches a vendor that does NOT require local egress when none is online', async () => {
    // The skip must be scoped to the declaring vendor: a cascade with no runtime online
    // has to keep working for everyone else.
    await dispatchVendor({
      env: { DEEPSEEK_API_KEY: 'sk-deepseek' } as VendorEnv,
      modelChain: ['direct/deepseek/deepseek-chat'],
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('serves a STREAMED kimi request instead of skipping it', async () => {
    // The relay is request/response, so Kimi cannot stream incrementally. Marking it
    // `noStream` would have made `dispatchVendorStream` skip the vendor outright — a
    // caller who streams would silently never reach the account they connected, which
    // is the same "connected but unused" failure this whole effort exists to end.
    const { calls, egress } = recordingEgress();
    const result = await dispatchVendorStream({
      env: { KIMI_CODE_API_KEY: 'sk-kimi-code' } as VendorEnv,
      modelChain: ['direct/kimi-code/kimi-for-coding'],
      messages: [{ role: 'user', content: 'hi' }],
      egress,
    });

    expect(result.vendorUsed).toBe('kimi-code');
    expect(calls).toHaveLength(1);
    // The relayed call is the NON-streaming one — asking the provider to stream would
    // just produce an SSE body the relay buffers whole anyway.
    expect(JSON.parse(calls[0]!.init.body as string).stream).not.toBe(true);
    const sse = await new Response(result.response.body).text();
    expect(sse).toContain('data: ');
    expect(sse).toContain('[DONE]');
  });

  it('classifies a relayed 403 exactly like a direct one', async () => {
    // The relay must not change what a failure MEANS — the edge-block diagnostic is
    // what the operator-facing remediation branches on.
    const egress = vi.fn(async () => new Response('<html>Forbidden</html>', {
      status: 403, headers: { 'content-type': 'text/html', 'cf-ray': 'ray-9' },
    }));
    let thrown: unknown;
    try {
      await dispatchVendor({
        env: { KIMI_CODE_API_KEY: 'sk-kimi-code' } as VendorEnv,
        modelChain: ['direct/kimi-code/kimi-for-coding'],
        messages: [{ role: 'user', content: 'hi' }],
        egress,
      });
    } catch (error) { thrown = error; }

    const attempts = (thrown as { attempts: ReadonlyArray<{ diagnostic?: UpstreamDiagnostic }> }).attempts;
    expect(attempts[0]?.diagnostic).toMatchObject({ status: 403, edgeBlocked: true });
  });
});

describe('a factory vendor builds a correct OpenAI-compatible request (cont.)', () => {
  function recordChatRequests() {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: typeof input === 'string' ? input : input.toString(), init: init ?? {} });
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    return calls;
  }

  it('POSTs to the vendor base URL with a Bearer auth header and the pinned model in the body', async () => {
    const calls = recordChatRequests();

    const env: VendorEnv = { GROQ_API_KEY: 'gsk_secret' };
    const result = await dispatchVendor({
      env,
      modelChain: ['direct/groq/llama-3.3-70b-versatile'],
      messages: [{ role: 'user', content: 'hi' }],
    });

    expect(result.vendorUsed).toBe('groq');
    expect(result.modelUsed).toBe('direct/groq/llama-3.3-70b-versatile');
    expect(result.content).toBe('ok');

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    // Correct base URL.
    expect(call.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    // Correct Bearer auth header.
    const headers = call.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer gsk_secret');
    expect(headers['Content-Type']).toBe('application/json');
    // The un-prefixed model id is sent to the upstream (prefix stripped).
    const sentBody = JSON.parse(call.init.body as string) as { model: string; messages: unknown[] };
    expect(sentBody.model).toBe('llama-3.3-70b-versatile');
    expect(sentBody.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('regression: keeps a vendor\'s non-/v1 root, key and model order intact', async () => {
    const calls = recordChatRequests();

    await dispatchVendor({
      env: { PERPLEXITY_API_KEY: 'pplx-secret' } as VendorEnv,
      modelChain: ['direct/perplexity/sonar-pro'],
      messages: [{ role: 'user', content: 'hi' }],
    });

    expect(calls.map((c) => c.url)).toEqual(['https://api.perplexity.ai/chat/completions']);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer pplx-secret');
    expect((JSON.parse(calls[0]!.init.body as string) as { model: string }).model).toBe('sonar-pro');
    expect(getModule('perplexity').catalog.map((entry) => entry.id)).toEqual(['sonar', 'sonar-pro', 'sonar-reasoning']);
  });

  it('an unbound vendor key is skipped (cascade falls through to the next candidate)', async () => {
    const seen: string[] = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (input: string | URL) => {
      seen.push(typeof input === 'string' ? input : input.toString());
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'served' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    // deepseek key unbound, groq key bound → the chain skips deepseek, serves on groq.
    const result = await dispatchVendor({
      env: { GROQ_API_KEY: 'gsk_secret' } as VendorEnv,
      modelChain: ['direct/deepseek/deepseek-chat', 'direct/groq/llama-3.3-70b-versatile'],
      messages: [{ role: 'user', content: 'hi' }],
    });

    expect(result.vendorUsed).toBe('groq');
    // deepseek never hit the network (no key) — only groq did.
    expect(seen).toEqual(['https://api.groq.com/openai/v1/chat/completions']);
  });
});

describe('passthroughVendorKeys', () => {
  it('exposes one key per factory vendor and copies bound keys (null when absent)', () => {
    expect(OPENAI_COMPATIBLE_VENDOR_KEYS.length).toBe(openAICompatibleModules.length);
    const out = passthroughVendorKeys({ GROQ_API_KEY: 'gsk', DEEPSEEK_API_KEY: 'dsk' } as VendorEnv);
    expect(out.GROQ_API_KEY).toBe('gsk');
    expect(out.DEEPSEEK_API_KEY).toBe('dsk');
    // An unbound vendor key is present as null (so the dispatcher's key check is honest).
    expect(out.OPENAI_API_KEY).toBeNull();
  });
});
