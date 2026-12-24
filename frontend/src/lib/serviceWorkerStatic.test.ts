import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The service worker's static-asset branch (public/sw.js): a stalled Cache Storage
 * must never hold a chunk past the network, a host "Not Found" 200 must never be
 * stored, and a dead network with no copy is a network error.
 */
describe('service worker: static assets', () => {
  const CHUNK = '/_next/static/chunks/91479-abc.js';
  const never = () => new Promise<never>(() => {});

  function boot(opts: { stallMatch?: boolean; stallOpen?: boolean; reply?: () => Response | Promise<Response> } = {}) {
    const listeners = new Map<string, (event: any) => void>();
    const put = vi.fn(async () => {});
    const caches = {
      open: vi.fn(async () => {
        if (opts.stallOpen) return never();
        return { match: async () => (opts.stallMatch ? never() : undefined), put, addAll: async () => {} };
      }),
      match: vi.fn(async () => (opts.stallMatch ? never() : undefined)),
      keys: async () => [],
      delete: async () => true,
    };
    const network = vi.fn(async (_req: unknown) => (opts.reply ? opts.reply() : new Response('console.log(1)', { headers: { 'content-type': 'application/javascript' } })));
    const claim = vi.fn();
    const skipWaiting = vi.fn();
    const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    runInNewContext(source, {
      URL, Request, Response, caches, fetch: network,
      // Resolved at call time so the test's fake timers drive the SW's bound.
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: any) => clearTimeout(id),
      self: {
        location: { origin: 'https://builderforce.ai' },
        clients: { claim },
        skipWaiting,
        addEventListener: (t: string, l: (event: any) => void) => listeners.set(t, l),
      },
    });
    const fetchChunk = (path = CHUNK): Promise<Response> => {
      let out!: Promise<Response>;
      listeners.get('fetch')!({
        request: { method: 'GET', mode: 'no-cors', url: `https://builderforce.ai${path}`, headers: { get: () => null } },
        respondWith: (p: Promise<Response>) => { out = p; },
      });
      return out;
    };
    return { fetchChunk, put, network, listeners, caches, claim, skipWaiting };
  }

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('claims clients immediately and completes activation even if cache cleanup stalls', async () => {
    const sw = boot();
    sw.caches.keys = never;
    const waitUntil = vi.fn();
    sw.listeners.get('activate')!({ waitUntil });
    expect(sw.claim).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2000);
    await waitUntil.mock.calls[0]![0];
  });

  it('keeps the message event alive until the update is accepted', () => {
    const sw = boot();
    const activation = Promise.resolve();
    sw.skipWaiting.mockReturnValue(activation);
    const waitUntil = vi.fn();
    sw.listeners.get('message')!({ data: 'SKIP_WAITING', waitUntil });
    expect(waitUntil).toHaveBeenCalledWith(activation);
  });

  it('regression: a stalled caches.match still answers from the network', async () => {
    const sw = boot({ stallMatch: true });
    const response = sw.fetchChunk();
    await vi.advanceTimersByTimeAsync(0);
    const res = await response;
    expect(await res.text()).toBe('console.log(1)');
    expect(sw.network).toHaveBeenCalledTimes(1);
  });

  it('regression: a stalled caches.open still answers from the network', async () => {
    const sw = boot({ stallOpen: true });
    const response = sw.fetchChunk();
    await vi.advanceTimersByTimeAsync(0);
    expect(await (await response).text()).toBe('console.log(1)');
  });

  it('stores a real script in the static cache', async () => {
    const sw = boot();
    const response = sw.fetchChunk();
    await vi.advanceTimersByTimeAsync(0);
    await response;
    await vi.advanceTimersByTimeAsync(0);
    expect(sw.put).toHaveBeenCalledTimes(1);
  });

  it('regression: a text/plain 200 for a /_next/static URL is not cached', async () => {
    const sw = boot({ reply: () => new Response('Not Found', { status: 200, headers: { 'content-type': 'text/plain' } }) });
    const response = sw.fetchChunk();
    await vi.advanceTimersByTimeAsync(0);
    await response;
    await vi.advanceTimersByTimeAsync(0);
    expect(sw.put).not.toHaveBeenCalled();
  });

  it('regression: a text/html 200 for a /_next/static URL is not cached', async () => {
    const sw = boot({ reply: () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }) });
    const response = sw.fetchChunk();
    await vi.advanceTimersByTimeAsync(0);
    await response;
    await vi.advanceTimersByTimeAsync(0);
    expect(sw.put).not.toHaveBeenCalled();
  });

  it('regression: a failed network with no cached copy is a network error, not a synthesized 404', async () => {
    const sw = boot({ reply: () => Promise.reject(new TypeError('Failed to fetch')) });
    const response = sw.fetchChunk();
    await vi.advanceTimersByTimeAsync(0);
    const res = await response;
    expect(res.type).toBe('error');
  });
});
