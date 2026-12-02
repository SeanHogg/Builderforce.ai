import { RegistryClient } from '@seanhogg/builderforce-webcontainers-core';
import { describe, expect, it, vi } from 'vitest';

describe('browser npm registry downloads', () => {
  it('recovers when a registry connection resets after HTTP 200 headers', async () => {
    const interrupted = new ReadableStream<Uint8Array>({
      start(controller) { controller.error(new TypeError('connection reset')); },
    });
    const packument = { name: 'jsesc', versions: {}, 'dist-tags': {} };
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(interrupted))
      .mockResolvedValueOnce(Response.json(packument));
    await expect(new RegistryClient({ fetch }).packument('jsesc')).resolves.toEqual(packument);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('preserves cancellation and permanent HTTP failures without retrying', async () => {
    const abort = new AbortController();
    const fetch = vi.fn(async () => {
      abort.abort();
      return new Response(new ReadableStream({ start(controller) { controller.error(new Error('cancelled')); } }));
    });
    await expect(new RegistryClient({ fetch, signal: abort.signal }).packument('jsesc')).rejects.toThrow('cancelled');
    expect(fetch).toHaveBeenCalledTimes(1);
    const denied = vi.fn(async () => new Response('', { status: 403 }));
    await expect(new RegistryClient({ fetch: denied }).packument('jsesc')).rejects.toThrow('403');
    expect(denied).toHaveBeenCalledTimes(1);
  });
});
