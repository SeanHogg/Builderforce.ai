import { afterEach, describe, expect, it, vi } from 'vitest';
import { bfiServeModule } from './bfiServe';
import { freetokenModule } from './freetoken';
import type { VendorEnv } from './types';
import { MODULES_BY_ID } from './registry/modules';
import { dispatchVendor, parseVendorPrefix, vendorForModel } from './registry';
import { passthroughEgress } from './__fixtures__/localEgress';

const originalFetch = globalThis.fetch;
afterEach(() => {
  (globalThis as { fetch: typeof fetch }).fetch = originalFetch;
});

function completion(content: string): Response {
  return new Response(JSON.stringify({
    choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
}

describe('bfiServeModule — Synapse as a self-hosted BYO vendor', () => {
  it('reads its own sentinel, never FreeToken', () => {
    expect(bfiServeModule.apiKeyFrom({ BFI_SERVE_CONFIG: '::http://127.0.0.1:11434::tenant-a1' } as VendorEnv)).toBe('::http://127.0.0.1:11434::tenant-a1');
    expect(bfiServeModule.apiKeyFrom({ FREETOKEN_CONFIG: '::http://127.0.0.1:1919::m' } as VendorEnv)).toBeNull();
  });

  it('is registered and routed by direct/bfi-serve/', () => {
    expect(MODULES_BY_ID['bfi-serve']).toBe(bfiServeModule);
    expect(parseVendorPrefix('direct/bfi-serve/default')).toEqual({ vendor: 'bfi-serve', modelId: 'default' });
    expect(vendorForModel('direct/bfi-serve/default')).toBe('bfi-serve');
  });

  it('is BYO-only, local egress, on-device, and streams — the same shape as FreeToken', () => {
    expect(bfiServeModule.autoRoute).toBe(false);
    expect(bfiServeModule.requiresLocalEgress).toBe(true);
    expect(bfiServeModule.runsOnDevice).toBe(true);
    expect(typeof bfiServeModule.callStream).toBe('function');
    expect(bfiServeModule.catalog).toEqual([{ id: 'default', label: 'Configured model (self-hosted BuilderForce Desktop)', brand: 'BuilderForce Desktop', tier: 'FREE' }]);
    expect(freetokenModule.catalog[0]!.label).toBe('Configured model (self-hosted FreeToken)');
  });

  it('POSTs to <baseUrl>/v1/chat/completions with the configured model', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: typeof input === 'string' ? input : input.toString(), init: init ?? {} });
      return completion('from synapse');
    }) as unknown as typeof fetch;
    const result = await dispatchVendor({
      env: { BFI_SERVE_CONFIG: '::http://127.0.0.1:11434/v1::tenant-a1' } as VendorEnv,
      modelChain: ['direct/bfi-serve/default'],
      messages: [{ role: 'user', content: 'hi' }],
      egress: passthroughEgress,
    });
    expect(result.vendorUsed).toBe('bfi-serve');
    expect(result.content).toBe('from synapse');
    expect(calls[0]!.url).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect((JSON.parse(calls[0]!.init.body as string) as { model: string }).model).toBe('tenant-a1');
  });
});
