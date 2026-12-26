/** A subscription refresh ends, answered or not, before the database ends the transaction it runs in. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { refreshAnthropicToken } from './anthropicOAuth';
import { refreshKimiOAuth } from './kimiOAuth';
import { refreshOpenAICodexToken } from './openaiCodexOAuth';
import { refreshXaiToken } from './xaiOAuth';

/** `HOLDER_IDLE_LIMIT` of `storedSubscription.ts`, with room for the write that follows. */
const MUST_END_WITHIN_MS = 25_000;
const discovery = { authorization_endpoint: 'https://auth.x.ai/authorize', token_endpoint: 'https://auth.x.ai/token' };
let limits: number[];

beforeEach(() => {
  limits = [];
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    limits.push(ms);
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('timed out', 'TimeoutError')), 1);
    return controller.signal;
  });
  // Discovery answers; a token endpoint never does, so only the signal can end the request.
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => (String(url).includes('.well-known')
    ? Promise.resolve(Response.json(discovery))
    : new Promise((_resolve, reject) => { init.signal!.addEventListener('abort', () => reject(init.signal!.reason)); }))));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([
  ['Anthropic', () => refreshAnthropicToken('r'), 1],
  ['OpenAI', () => refreshOpenAICodexToken('r'), 1],
  ['xAI', () => refreshXaiToken('r'), 2],
  ['Kimi', () => refreshKimiOAuth('r'), 1],
] as const)('regression: a %s refresh that is never answered gives up in time', async (_name, refresh, requests) => {
  await expect(refresh()).rejects.toThrow('timed out');
  expect(limits).toHaveLength(requests);
  expect(limits.reduce((sum, ms) => sum + ms, 0)).toBeLessThan(MUST_END_WITHIN_MS);
});
