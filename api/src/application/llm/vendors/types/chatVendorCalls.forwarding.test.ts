import { afterEach, describe, expect, it, vi } from 'vitest';
import { openRouterEmbeddingModule } from '../../embeddingVendors/openrouter';
import { voyageEmbeddingModule } from '../../embeddingVendors/voyage';
import { singleCallImageVendor } from '../../imageVendors/singleCallImageVendor';
import { DEFAULT_IMAGE_VENDOR_CALL_TIMEOUT_MS } from '../../imageVendors/types';
import { chatVendorCalls, DEFAULT_VENDOR_CALL_TIMEOUT_MS, type VendorCallParams } from '../types';

// The per-call fields a caller sets must reach the wire through each shared vendor builder:
// dropping one is silent (a longer timeout, an abort or a host egress simply stops applying).

const chatAnswer = () => Response.json({ choices: [{ message: { content: 'ok' } }] }, { headers: { 'x-quota': '9' } });
const streamAnswer = () => new Response('data: {"choices":[]}\n\n', { status: 200, headers: { 'x-quota': '9' } });

const calls = chatVendorCalls({ vendorId: 'groq', connect: ({ apiKey }) => ({ endpoint: 'https://v.example/chat', apiKey }) });
const params: VendorCallParams = { apiKey: 'k', model: 'm', messages: [{ role: 'user', content: 'hi' }] };
const never = (signal: AbortSignal) => new Promise<Response>((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe.each([
  { method: 'call' as const, answer: chatAnswer },
  { method: 'callStream' as const, answer: streamAnswer },
])('chatVendorCalls.$method forwards', ({ method, answer }) => {
  it('title', async () => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => answer());
    vi.stubGlobal('fetch', fetched);
    await calls[method]({ ...params, title: 'My app' });
    await calls[method](params);
    expect(fetched.mock.calls.map(([, init]) => (init.headers as Record<string, string>)['X-Title'])).toEqual(['My app', 'Builderforce.ai']);
  });

  it('timeoutMs, over the shared default', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => never(init.signal!)));
    const settled = vi.fn();
    const pending = calls[method]({ ...params, timeoutMs: DEFAULT_VENDOR_CALL_TIMEOUT_MS * 2 }).catch(settled);
    await vi.advanceTimersByTimeAsync(DEFAULT_VENDOR_CALL_TIMEOUT_MS * 2 - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled.mock.calls[0]![0]).toMatchObject({ name: 'VendorRetryableError', status: 408 });
  });

  it('signal', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => never(init.signal!)));
    const abort = new AbortController();
    const pending = calls[method]({ ...params, signal: abort.signal });
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'RequestAbortedError' });
  });

  it('observeHeaders', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer()));
    const observed = vi.fn();
    await calls[method]({ ...params, observeHeaders: (headers) => observed(headers.get('x-quota')) });
    expect(observed).toHaveBeenCalledWith('9');
  });

  it('egress, instead of the Worker\'s own fetch', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    const egress = vi.fn(async () => answer());
    await calls[method]({ ...params, egress });
    expect(egress).toHaveBeenCalledWith('https://v.example/chat', expect.objectContaining({ method: 'POST' }), expect.any(AbortSignal));
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('media vendor builders', () => {
  it.each([
    { module: openRouterEmbeddingModule, referer: 'https://builderforce.ai' },
    { module: voyageEmbeddingModule, referer: undefined },
  ])('$module.id embeddings send HTTP-Referer: $referer', async ({ module, referer }) => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: [{ embedding: [1], index: 0 }] }));
    vi.stubGlobal('fetch', fetched);
    await module.embed({ apiKey: 'k', model: 'm', input: 'x' });
    expect((fetched.mock.calls[0]![1].headers as Record<string, string>)['HTTP-Referer']).toBe(referer);
  });

  it.each([
    { timeoutMs: undefined, waits: DEFAULT_IMAGE_VENDOR_CALL_TIMEOUT_MS },
    { timeoutMs: 1_000, waits: 1_000 },
    { timeoutMs: DEFAULT_IMAGE_VENDOR_CALL_TIMEOUT_MS * 2, waits: DEFAULT_IMAGE_VENDOR_CALL_TIMEOUT_MS * 2 },
  ])('singleCallImageVendor gives up after $waits ms for timeoutMs $timeoutMs', async ({ timeoutMs, waits }) => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => never(init.signal!)));
    const vendor = singleCallImageVendor({
      id: 'together', catalog: [], defaultTier: 'FREE', apiKeyFrom: () => 'k',
      request: () => ({ endpoint: 'https://v.example/image', body: {} }),
      parse: (model) => ({ created: 0, model, data: [] }),
    });
    const settled = vi.fn();
    const pending = vendor.generate({ apiKey: 'k', model: 'm', prompt: 'p', timeoutMs }).catch(settled);
    await vi.advanceTimersByTimeAsync(waits - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled.mock.calls[0]![0]).toMatchObject({ status: 408 });
  });
});
