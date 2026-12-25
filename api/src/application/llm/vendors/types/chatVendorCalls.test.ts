import { afterEach, describe, expect, it, vi } from 'vitest';
import { azureOpenAiModule } from '../azureOpenai';
import { cloudflareModule } from '../cloudflare';
import { freetokenModule } from '../freetoken';
import { ollamaLocalModule } from '../ollamaLocal';
import { openAICompatibleModulesById } from '../openaiCompatibleVendors';
import { openRouterModule } from '../openrouter';
import type { VendorCallParams, VendorModule } from '../types';

// Every module whose `call` / `callStream` is now derived from `chatVendorCalls`: the request
// each one put on the wire when it spelled the transport itself.
const params = (apiKey: string, model = 'm'): VendorCallParams => ({ apiKey, model, messages: [{ role: 'user', content: 'hi' }] });

async function sent(mod: VendorModule, p: VendorCallParams, streamed = false) {
  const seen: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return streamed
      ? new Response('data: {"choices":[]}\n\n', { status: 200 })
      : Response.json({ choices: [{ message: { content: 'ok' } }], message: { content: 'ok' } });
  }));
  await (streamed ? mod.callStream!(p) : mod.call(p));
  return seen[0]!;
}

afterEach(() => vi.unstubAllGlobals());

describe('chatVendorCalls', () => {
  it('regression: only the vendors that sent an explicit `stream: false` still do', async () => {
    expect((await sent(openAICompatibleModulesById['groq']!, params('k'))).body.stream).toBe(false);
    expect((await sent(freetokenModule, params('k::http://127.0.0.1:1919::local'))).body.stream).toBe(false);
    expect((await sent(ollamaLocalModule, params('::http://127.0.0.1:11434::local'))).body.stream).toBe(false);
    expect((await sent(openRouterModule, params('k'))).body).not.toHaveProperty('stream');
    expect((await sent(cloudflareModule, params('t::acct'))).body).not.toHaveProperty('stream');
    expect((await sent(azureOpenAiModule, params('k::https://a.example/chat'))).body).not.toHaveProperty('stream');
  });

  it('regression: a connection that names its model dispatches it, never the requested id', async () => {
    const streamed = await sent(freetokenModule, params('k::http://127.0.0.1:1919/v1::local', 'default'), true);
    expect(streamed.url).toBe('http://127.0.0.1:1919/v1/chat/completions');
    expect(streamed.body).toMatchObject({ model: 'local', stream: true });
    const native = await sent(ollamaLocalModule, params('::http://127.0.0.1:11434::local', 'default'));
    expect(native.url).toBe('http://127.0.0.1:11434/api/chat');
    expect(native.body.model).toBe('local');
  });

  it('regression: each vendor keeps its own endpoint, credential and headers', async () => {
    const cf = await sent(cloudflareModule, params('t::acct'));
    expect(cf.url).toBe('https://api.cloudflare.com/client/v4/accounts/acct/ai/v1/chat/completions');
    expect(cf.headers.Authorization).toBe('Bearer t');
    const azure = await sent(azureOpenAiModule, params('k::https://a.example/chat'), true);
    expect(azure).toMatchObject({ url: 'https://a.example/chat', headers: { 'api-key': 'k' } });
    const router = await sent(openRouterModule, params('k'), true);
    expect(router.headers['HTTP-Referer']).toBe('https://builderforce.ai');
    expect(router.body.usage).toEqual({ include: true });
  });

  it('regression: a vendor without SSE still offers no stream', () => {
    expect(cloudflareModule.callStream).toBeUndefined();
    expect(ollamaLocalModule.callStream).toBeUndefined();
    expect(freetokenModule.callStream).toBeTypeOf('function');
  });

  it('regression: a malformed or half-set credential is refused, not mis-parsed', async () => {
    await expect(cloudflareModule.call(params('only-token'))).rejects.toThrow('malformed cloudflare apiKey sentinel');
    expect(cloudflareModule.apiKeyFrom({ CLOUDFLARE_AI_API_TOKEN: 't' } as never)).toBeNull();
    expect(cloudflareModule.apiKeyFrom({ CLOUDFLARE_AI_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' } as never)).toBe('t::a');
  });
});
