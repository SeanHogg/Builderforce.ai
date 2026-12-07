import { afterEach, describe, expect, it, vi } from 'vitest';

const getCloudflareContext = vi.fn();
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: (...args: unknown[]) => getCloudflareContext(...args) }));

import { fetchPublishedAsset } from './publishedAsset';

describe('fetchPublishedAsset', () => {
  afterEach(() => {
    getCloudflareContext.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('regression: reads through the OpenNext getCloudflareContext ASSETS binding on the server — never a self-fetch', async () => {
    const assets = { fetch: vi.fn(async () => new Response('body')) };
    const network = vi.fn();
    getCloudflareContext.mockReturnValue({ env: { ASSETS: assets } });
    vi.stubGlobal('fetch', network);
    vi.stubGlobal('window', undefined);

    const response = await fetchPublishedAsset('/blog-i18n/en/post.md?v=1', 'https://builderforce.ai');

    expect(await response.text()).toBe('body');
    expect(String((assets.fetch.mock.calls[0] as unknown[])[0])).toBe('https://builderforce.ai/blog-i18n/en/post.md?v=1');
    expect(network).not.toHaveBeenCalled();
  });

  it('regression: falls back to the network when there is no Cloudflare context (next dev), reporting it', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const network = vi.fn(async () => new Response('body'));
    getCloudflareContext.mockImplementation(() => {
      throw new Error('\n\nERROR: `getCloudflareContext` has been called without having called `initOpenNextCloudflareForDev`');
    });
    vi.stubGlobal('fetch', network);
    vi.stubGlobal('window', undefined);

    await fetchPublishedAsset('/i18n/fr.json?v=1', 'https://example.test');

    expect(network).toHaveBeenCalledWith('https://example.test/i18n/fr.json?v=1', { signal: undefined });
    expect(debug).toHaveBeenCalled();
  });

  it('falls back to a plain network fetch with no cache mode when the context has no binding', async () => {
    const network = vi.fn(async () => new Response('body'));
    getCloudflareContext.mockReturnValue({ env: {} });
    vi.stubGlobal('fetch', network);
    vi.stubGlobal('window', undefined);

    await fetchPublishedAsset('/i18n/fr.json?v=1', 'https://example.test');

    expect(network).toHaveBeenCalledWith('https://example.test/i18n/fr.json?v=1', { signal: undefined });
  });

  it('regression: an UNEXPECTED context failure is reported at error level once per isolate, then falls back to the network', async () => {
    vi.resetModules();
    const { fetchPublishedAsset: fresh } = await import('./publishedAsset');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const network = vi.fn(async () => new Response('body'));
    getCloudflareContext.mockImplementation(() => {
      throw new Error('boom: unrelated failure');
    });
    vi.stubGlobal('fetch', network);
    vi.stubGlobal('window', undefined);

    await fresh('/i18n/fr.json?v=1', 'https://example.test');
    await fresh('/i18n/fr.json?v=1', 'https://example.test');

    expect(network).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(1);
    expect(debug).not.toHaveBeenCalled();
  });

  it('regression: a Cloudflare context with no ASSETS binding is reported at error level, not debug', async () => {
    vi.resetModules();
    const { fetchPublishedAsset: fresh } = await import('./publishedAsset');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const network = vi.fn(async () => new Response('body'));
    getCloudflareContext.mockReturnValue({ env: {} });
    vi.stubGlobal('fetch', network);
    vi.stubGlobal('window', undefined);

    await fresh('/i18n/fr.json?v=1', 'https://example.test');

    expect(error).toHaveBeenCalledTimes(1);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('never consults the Cloudflare context in the browser', async () => {
    const network = vi.fn(async () => new Response('body'));
    vi.stubGlobal('fetch', network);

    await fetchPublishedAsset('/i18n/fr.json', '');

    expect(getCloudflareContext).not.toHaveBeenCalled();
  });
});
