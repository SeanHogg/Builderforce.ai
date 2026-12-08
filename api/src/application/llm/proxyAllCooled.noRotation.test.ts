import { describe, expect, it, vi } from 'vitest';
import { resolveEmptyChain } from './proxyAllCooled';
import type { ProxyRuntime } from './proxyConfig';
import type { ChatCompletionRequest } from './proxyTypes';
import type { VendorId } from './vendors';

const failure = () => ({
  response: new Response(JSON.stringify({ error: { message: 'busy', code: 429 } }), { status: 429, headers: { 'content-type': 'application/json' } }),
  paidOverflow: true,
});

// Ids that resolve to the connected vendors (`vendorForModel`): a bare Anthropic catalog id
// and an explicit `direct/openai/` pin. An `<org>/<slug>` id is OpenRouter's, never the tenant's.
function harness() {
  const dispatch = vi.fn(async (_models: string[]) => failure());
  const rt = {
    cfg: { byoDiagnostics: {}, modelPool: [], backstopModels: [], disablePaidOverflow: false, env: {} },
    funding: { byoStrict: true, connectedByoVendors: new Set(['anthropic', 'openai']), isTenantFunded: () => true },
    dispatcher: { dispatch, dispatchBackstop: vi.fn(async () => null) },
    finalize: (r: unknown) => r,
  } as unknown as ProxyRuntime;
  const ctx = {
    body: { messages: [], routingMode: 'byo_pool' } as unknown as ChatCompletionRequest,
    traceId: 't', startedAt: 0,
    seed: ['claude-sonnet-5', 'direct/openai/gpt-b'], seedHead: ['claude-sonnet-5', 'direct/openai/gpt-b'],
    pinnedHint: 'claude-sonnet-5', cooledSet: new Set<string>(), cooledVendors: new Set<VendorId>(), cacheKey: null,
  };
  return { rt, ctx, dispatch };
}

describe('resolveEmptyChain with rotation off (PRD 51 D3)', () => {
  it('regression: the all-cooled BYO probe tries only the first account and the failure is stamped FAILOVER_DISABLED', async () => {
    const { rt, ctx, dispatch } = harness();
    const result = await resolveEmptyChain(rt, { ...ctx, byoNoRotation: true, fullChainLength: 2 }) as unknown as { response: Response };
    expect(dispatch.mock.calls[0]![0]).toEqual(['claude-sonnet-5']);
    const body = await result.response.json() as { error: { code: string; reason: string } };
    expect(body.error.code).toBe('FAILOVER_DISABLED');
    expect(body.error.reason).toBe('auto_select_off');
  });

  it('with rotation on the probe still cascades through every connected flagship, unstamped', async () => {
    const { rt, ctx, dispatch } = harness();
    const result = await resolveEmptyChain(rt, ctx) as unknown as { response: Response };
    expect(dispatch.mock.calls[0]![0]).toEqual(['claude-sonnet-5', 'direct/openai/gpt-b']);
    const body = await result.response.json() as { error: { code: number } };
    expect(body.error.code).toBe(429);
  });
});
