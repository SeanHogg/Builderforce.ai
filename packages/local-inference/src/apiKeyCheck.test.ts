import { describe, expect, it, vi } from 'vitest';
import { API_KEY_RUNTIMES, checkApiKey, localRuntime, normalizeApiKey, type FetchLike } from './index.js';

const xai = localRuntime('key-xai');
const answer = (status: number, body: unknown): FetchLike => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

describe('the key in a paste', () => {
  it('regression: the wrapping a key is copied with is not part of it', () => {
    for (const raw of [
      'xai-abc', '  xai-abc\n', '"xai-abc"', "'xai-abc',", 'Bearer xai-abc', 'Authorization: Bearer xai-abc', 'XAI_API_KEY=xai-abc',
      'export XAI_API_KEY="xai-abc"', '$env:XAI_API_KEY = "xai-abc"', 'set XAI_API_KEY=xai-abc', '\uFEFFxai-abc\u200B', 'xai-\r\n  abc',
    ]) expect(normalizeApiKey(raw), JSON.stringify(raw)).toBe('xai-abc');
  });

  it('keeps a key that ends in base64 padding, and refuses what no header could carry', () => {
    expect(normalizeApiKey('abcdef==')).toBe('abcdef==');
    for (const raw of ['', '   ', 'xai-…', 'my key is here']) expect(normalizeApiKey(raw)).toBeNull();
  });
});

describe('asking the provider', () => {
  it('sends the cleaned key only to the provider, and answers the key to store', async () => {
    const request = vi.fn<FetchLike>(answer(200, { data: [{ id: 'grok-4' }] }));
    expect(await checkApiKey(request, xai, ' "xai-abc" ')).toEqual({ outcome: 'ok', key: 'xai-abc' });
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith('https://api.x.ai/v1/models', expect.objectContaining({
      redirect: 'error', headers: expect.objectContaining({ authorization: 'Bearer xai-abc' }),
    }));
  });

  it('regression: a refusal keeps the provider\'s own reason, in every shape they use, without the key', async () => {
    for (const body of [
      { code: 'invalid-argument', error: 'Incorrect API key provided: xai-abc' }, { error: { message: 'Incorrect API key provided: xai-abc' } },
      { message: 'Incorrect API key provided: xai-abc' }, [{ error: { message: 'Incorrect API key provided: xai-abc' } }],
    ]) {
      expect(await checkApiKey(answer(400, body), xai, 'xai-abc')).toEqual({
        outcome: 'refused', key: 'xai-abc', status: 400, rejected: true, message: 'Incorrect API key provided: ***',
      });
    }
  });

  it('regression: a refusal whose body cannot be read is still a refusal', async () => {
    const cut: FetchLike = async () => { const res = new Response('x', { status: 401 }); await res.text(); return res; };
    expect(await checkApiKey(cut, xai, 'xai-abc')).toEqual({ outcome: 'refused', key: 'xai-abc', status: 401, rejected: true });
  });

  it('a key without the right to list models is not called a wrong key', async () => {
    expect(await checkApiKey(answer(403, { error: 'no permission' }), xai, 'xai-abc')).toMatchObject({ outcome: 'refused', rejected: false });
  });

  it('regression: no verdict is not a refusal', async () => {
    const down: FetchLike = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { message: 'getaddrinfo ENOTFOUND api.x.ai' } }); };
    expect(await checkApiKey(down, xai, 'xai-abc')).toEqual({ outcome: 'unavailable', key: 'xai-abc', message: 'fetch failed: getaddrinfo ENOTFOUND api.x.ai' });
    for (const status of [429, 503]) expect(await checkApiKey(answer(status, '<html>'), xai, 'xai-abc')).toEqual({ outcome: 'unavailable', key: 'xai-abc', status });
    const silent: FetchLike = (_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await checkApiKey(silent, xai, 'xai-abc', { timeoutMs: 5 })).toEqual({ outcome: 'unavailable', key: 'xai-abc' });
  });

  it('says so when the key may use no model, and asks nobody about a paste that is no key', async () => {
    expect(await checkApiKey(answer(200, { data: [] }), xai, 'xai-abc')).toEqual({ outcome: 'no_models', key: 'xai-abc' });
    const request = vi.fn<FetchLike>();
    expect(await checkApiKey(request, xai, 'two words')).toEqual({ outcome: 'malformed' });
    expect(request).not.toHaveBeenCalled();
  });

  it('regression: OpenRouter lists its models to anyone, so its key is checked where a key is needed', async () => {
    const request = vi.fn<FetchLike>(answer(200, { data: { label: 'mine' } }));
    expect(await checkApiKey(request, localRuntime('key-openrouter'), 'sk-or-1')).toMatchObject({ outcome: 'ok' });
    expect(request.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/key');
  });
});

it('every key runtime names where a key is made', () => {
  for (const runtime of API_KEY_RUNTIMES) expect(runtime.keyPageUrl, runtime.id).toMatch(/^https:\/\//);
});
