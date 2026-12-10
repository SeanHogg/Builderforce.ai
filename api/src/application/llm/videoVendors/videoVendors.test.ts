import { afterEach, describe, expect, it, vi } from 'vitest';
import { VendorFatalError, VendorRetryableError } from '../vendors/types';
import { clampVideoDuration } from './types';
import { pollinationsVideoModule, pollinationsVideoUrl } from './pollinations';
import { buildOmniBody, classifyOmniInteraction, googleVideoModule } from './googleai';
import { maxVideoSecondsFor, videoChainConfigured, videoModelChainForPlan, videoSecondsFor } from './registry';

const originalFetch = globalThis.fetch;
afterEach(() => { (globalThis as { fetch: typeof fetch }).fetch = originalFetch; });

function mockFetch(respond: (url: string, init?: RequestInit) => Response) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => respond(String(input), init));
  (globalThis as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return fn;
}

const MP4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

describe('clampVideoDuration', () => {
  it('picks the nearest allowed length, ties to the shorter', () => {
    expect(clampVideoDuration({ durations: [4, 6, 8] }, 5)).toBe(4);
    expect(clampVideoDuration({ durations: [4, 6, 8] }, 7.5)).toBe(8);
    expect(clampVideoDuration({ durations: [5] }, 12)).toBe(5);
    expect(clampVideoDuration({ durations: [5, 10] }, Number.NaN)).toBe(5);
  });
});

describe('plan chains', () => {
  it('free plans get only the cheap model; paid plans lead with quality and keep it as fallback', () => {
    expect(videoModelChainForPlan(false)).toEqual(['pollinations/alibaba/wan-2.2-fast']);
    const paid = videoModelChainForPlan(true);
    expect(paid[0]).toBe('pollinations/bytedance/seedance-1-pro-fast');
    expect(paid).toContain('googleai/gemini-omni-1.2-flash');
    expect(paid[paid.length - 1]).toBe('pollinations/alibaba/wan-2.2-fast');
  });

  it('reserves the longest clip a chain could bill', () => {
    expect(videoSecondsFor('pollinations/google/veo-3.1-fast', 5)).toBe(4);
    expect(maxVideoSecondsFor(videoModelChainForPlan(true), 10)).toBe(10);
  });

  it('knows whether any vendor in a chain has a key', () => {
    expect(videoChainConfigured({}, videoModelChainForPlan(false))).toBe(false);
    expect(videoChainConfigured({ GOOGLE_API_KEY: 'g' }, videoModelChainForPlan(false))).toBe(false);
    expect(videoChainConfigured({ GOOGLE_API_KEY: 'g' }, videoModelChainForPlan(true))).toBe(true);
  });
});

describe('pollinations video', () => {
  it('builds the prompt-in-path URL with the first frame', () => {
    const url = new URL(pollinationsVideoUrl({ apiKey: 'k', model: 'alibaba/wan-2.2-fast', prompt: 'a red fox', durationSeconds: 5, aspectRatio: '9:16', imageUrl: 'https://img/x.png' }));
    expect(url.host).toBe('gen.pollinations.ai');
    expect(url.pathname).toBe('/video/a%20red%20fox');
    expect(url.searchParams.get('aspectRatio')).toBe('9:16');
    expect(url.searchParams.get('image')).toBe('https://img/x.png');
  });

  it('returns the MP4 bytes synchronously, with the secret key as a Bearer token', async () => {
    const fetchFn = mockFetch(() => new Response(MP4, { status: 200, headers: { 'Content-Type': 'video/mp4' } }));
    const step = await pollinationsVideoModule.start({ apiKey: 'sk_x', model: 'alibaba/wan-2.2-fast', prompt: 'p', durationSeconds: 5, aspectRatio: '16:9' });
    expect(step.kind).toBe('done');
    expect((fetchFn.mock.calls[0]![1]!.headers as Record<string, string>).Authorization).toBe('Bearer sk_x');
  });

  it('treats a JSON 200 as retryable and a spent balance (402) as retryable', async () => {
    mockFetch(() => new Response('{"queued":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    await expect(pollinationsVideoModule.start({ apiKey: 'k', model: 'm', prompt: 'p', durationSeconds: 5, aspectRatio: '16:9' })).rejects.toBeInstanceOf(VendorRetryableError);
    mockFetch(() => new Response('out of pollen', { status: 402 }));
    await expect(pollinationsVideoModule.start({ apiKey: 'k', model: 'm', prompt: 'p', durationSeconds: 5, aspectRatio: '16:9' })).rejects.toBeInstanceOf(VendorRetryableError);
  });

  it('treats a 400 as fatal', async () => {
    mockFetch(() => new Response('bad prompt', { status: 400 }));
    await expect(pollinationsVideoModule.start({ apiKey: 'k', model: 'm', prompt: 'p', durationSeconds: 5, aspectRatio: '16:9' })).rejects.toBeInstanceOf(VendorFatalError);
  });
});

describe('google omni video', () => {
  it('asks for landscape when a square clip is requested, and for the priced 720p', () => {
    const body = buildOmniBody({ apiKey: 'k', model: 'm', prompt: 'p', durationSeconds: 6, aspectRatio: '1:1' }, null);
    expect(body).toMatchObject({ model: 'm', input: [{ type: 'text', text: 'p' }], response_format: { type: 'video', aspect_ratio: '16:9', resolution: '720p', duration: '6s' } });
  });

  it('puts the first frame ahead of the prompt', () => {
    const body = buildOmniBody({ apiKey: 'k', model: 'm', prompt: 'p', durationSeconds: 4, aspectRatio: '9:16' }, { data: 'QQ==', mimeType: 'image/png' });
    expect(body).toMatchObject({ input: [{ type: 'image', data: 'QQ==', mime_type: 'image/png' }, { type: 'text' }] });
  });

  it('reads the clip out of the model_output step, inline or by uri', () => {
    const inline = classifyOmniInteraction('m', { steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: 'QUJD' }] }] });
    expect(inline).toMatchObject({ kind: 'inline', mimeType: 'video/mp4' });
    expect(classifyOmniInteraction('m', { steps: [{ type: 'model_output', content: [{ type: 'video', uri: 'https://v/1' }] }] })).toEqual({ kind: 'uri', uri: 'https://v/1' });
    expect(() => classifyOmniInteraction('m', { steps: [{ type: 'model_output', content: [] }] })).toThrow(/no video/);
  });

  it('regression: renders synchronously through /interactions with the key header (no predictLongRunning)', async () => {
    const fetchFn = mockFetch(() => Response.json({ steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: 'QUJD' }] }] }));
    const started = await googleVideoModule.start({ apiKey: 'gk', model: 'gemini-omni-1.2-flash', prompt: 'p', durationSeconds: 8, aspectRatio: '16:9' });
    expect(started.kind).toBe('done');
    expect(String(fetchFn.mock.calls[0]![0])).toMatch(/\/v1beta\/interactions$/);
    const headers = fetchFn.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('gk');
    expect(headers.Authorization).toBeUndefined();
  });
});

describe('google omni hosted (uri) clips', () => {
  const FILE = 'https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media';
  const uriInteraction = (uri: string) => Response.json({ steps: [{ type: 'model_output', content: [{ type: 'video', uri }] }] });
  const params = { apiKey: 'gk', model: 'gemini-omni-1.2-flash', prompt: 'p', durationSeconds: 8, aspectRatio: '16:9' as const };

  it('regression: offers the 4/6/8s lengths the billing was built on', () => {
    expect(googleVideoModule.catalog[0]!.durations).toEqual([4, 6, 8]);
  });

  it('regression: a non-Google uri host is refused without any request carrying the key', async () => {
    const fetchFn = mockFetch(() => uriInteraction('https://evil.example.com/files/abc123'));
    await expect(googleVideoModule.start(params)).rejects.toBeInstanceOf(VendorFatalError);
    await expect(googleVideoModule.start(params)).rejects.toThrow(/evil\.example\.com/);
    // only the interactions POST went out; nothing followed the uri
    for (const call of fetchFn.mock.calls) expect(String(call[0])).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/interactions$/);
  });

  it('regression: a look-alike host (notgoogleapis.com) is refused', async () => {
    mockFetch(() => uriInteraction('https://notgoogleapis.com/v1beta/files/abc123'));
    await expect(googleVideoModule.start(params)).rejects.toBeInstanceOf(VendorFatalError);
  });

  it('regression: a malformed uri is refused as invalid-uri and never fetched', async () => {
    const fetchFn = mockFetch(() => uriInteraction('not a url'));
    await expect(googleVideoModule.start(params)).rejects.toBeInstanceOf(VendorFatalError);
    await expect(googleVideoModule.start(params)).rejects.toThrow(/invalid-uri/);
    for (const call of fetchFn.mock.calls) expect(String(call[0])).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/interactions$/);
  });

  it('parks a not-yet-ACTIVE file as pending with the uri as handle, and poll downloads once ACTIVE', async () => {
    let state = 'PROCESSING';
    mockFetch((url) => {
      if (url.endsWith('/interactions')) return uriInteraction(FILE);
      if (url.endsWith('/files/abc123')) return Response.json({ state });
      return new Response(MP4, { status: 200, headers: { 'Content-Type': 'video/mp4' } });
    });
    const started = await googleVideoModule.start(params);
    expect(started).toEqual({ kind: 'pending', handle: FILE, retryAfterMs: 5_000 });
    expect(await googleVideoModule.poll({ apiKey: 'gk', model: params.model, handle: FILE })).toMatchObject({ kind: 'pending' });
    state = 'ACTIVE';
    const done = await googleVideoModule.poll({ apiKey: 'gk', model: params.model, handle: FILE });
    expect(done).toMatchObject({ kind: 'done', mimeType: 'video/mp4' });
  });

  it('a FAILED file is retryable so the cascade moves on', async () => {
    mockFetch((url) => (url.endsWith('/files/abc123') ? Response.json({ state: 'FAILED' }) : uriInteraction(FILE)));
    await expect(googleVideoModule.start(params)).rejects.toBeInstanceOf(VendorRetryableError);
  });
});
