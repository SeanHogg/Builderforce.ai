import { afterEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', async (original) => ({
  ...(await original<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: reported,
}));
import { dispatchEmbeddingVendor, EmbeddingCascadeExhaustedError } from './embeddingVendors/registry';
import { dispatchImageVendor, ImageCascadeExhaustedError } from './imageVendors/registry';
import { VendorFatalError } from './vendors/types';

// Both dispatchers now walk their candidates through `walkMediaCascade`; these pin what each
// one reported when it had its own loop.
const respond = (...answers: Array<() => Response>) => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { urls.push(String(url)); return answers[urls.length - 1]!(); }));
  return urls;
};
const down = () => new Response('down', { status: 503 });

afterEach(() => { vi.unstubAllGlobals(); reported.mockClear(); });

describe('walkMediaCascade', () => {
  it('regression: the image chain fails over, keeps the prefixed id and words its own log line', async () => {
    respond(down, () => Response.json({ data: [{ url: 'https://x/y.png' }] }));
    const result = await dispatchImageVendor({
      env: { TOGETHER_API_KEY: 'k' }, prompt: 'p',
      modelChain: ['fluxapi/flux-kontext-pro', 'together/a', 'together/b'],
    });
    expect(result).toMatchObject({ modelUsed: 'together/b', vendorUsed: 'together', data: [{ url: 'https://x/y.png' }] });
    expect(result.attempts).toEqual([{ model: 'together/a', vendor: 'together', status: 503, error: expect.stringContaining('[together/a] 503') }]);
    expect(reported.mock.calls[0]![1]).toMatchObject({
      source: 'application/llm/imageVendors/registry.ts', operation: 'dispatchImageVendor', level: 'warning',
      context: { logMessage: '[imageVendors] together/together/a returned 503; trying next in chain (1/3 failed)' },
    });
  });

  it('regression: the embeddings cascade fails over on each vendor default and words its own log line', async () => {
    respond(down, () => Response.json({ data: [{ embedding: [1], index: 0 }], model: 'voyage-3-lite' }));
    const result = await dispatchEmbeddingVendor({ env: { OPENROUTER_API_KEY: 'o', VOYAGE_API_KEY: 'v' }, input: 'x' });
    expect(result).toMatchObject({ vendorUsed: 'voyage', model: 'voyage-3-lite' });
    expect(reported.mock.calls[0]![1]).toMatchObject({
      source: 'application/llm/embeddingVendors/registry.ts', operation: 'dispatchEmbeddingVendor',
      context: { logMessage: expect.stringMatching(/^\[embeddingVendors\] openrouter\/.* returned 503; failing over \(1\/3 failed\)$/) },
    });
  });

  it('regression: an exhausted cascade names the skipped vendors in the surface\'s own error', async () => {
    respond(down);
    const image = await dispatchImageVendor({ env: { TOGETHER_API_KEY: 'k' }, prompt: 'p', modelChain: ['fluxapi/f', 'together/a'] }).catch((e) => e);
    expect(image).toBeInstanceOf(ImageCascadeExhaustedError);
    expect(image.skippedNoKey).toEqual(['fluxapi:fluxapi/f']);
    const embedding = await dispatchEmbeddingVendor({ env: {}, input: 'x', model: 'voyage/voyage-3' }).catch((e) => e);
    expect(embedding).toBeInstanceOf(EmbeddingCascadeExhaustedError);
    expect(embedding.skippedNoKey).toEqual(['voyage:voyage-3']);
  });

  it('regression: a fatal 400 bubbles at once, without trying the next vendor', async () => {
    const urls = respond(() => new Response('bad', { status: 400 }));
    await expect(dispatchImageVendor({ env: { TOGETHER_API_KEY: 'k' }, prompt: 'p', modelChain: ['together/a', 'together/b'] })).rejects.toBeInstanceOf(VendorFatalError);
    expect(urls).toHaveLength(1);
  });
});
