import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { postAnthropicMessages, postCodexResponses } from './subscriptionPassthrough';
import { ANTHROPIC_OAUTH_BETA } from './anthropicOAuth';

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const call = () => fetchMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }];

describe('postCodexResponses', () => {
  it('posts to the Codex backend as the connected account, forcing store:false', async () => {
    await postCodexResponses({ accessToken: 'tok', accountId: 'acct' }, { model: 'm', store: true }, undefined);
    const [url, init] = call();
    expect(url).toBe('https://chatgpt.com/backend-api/codex/responses');
    expect(init.headers).toMatchObject({ authorization: 'Bearer tok', 'ChatGPT-Account-Id': 'acct', accept: 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ model: 'm', store: false });
  });

  it('forwards the caller accept header', async () => {
    await postCodexResponses({ accessToken: 't', accountId: 'a' }, {}, 'text/event-stream');
    expect(call()[1].headers.accept).toBe('text/event-stream');
  });
});

describe('postAnthropicMessages', () => {
  const parsed = { model: 'claude', messages: [] };

  it('an API key passes the caller body verbatim under x-api-key with the default version', async () => {
    await postAnthropicMessages({ mode: 'api_key', key: 'sk-ant' } as never, parsed, '{"raw":true}', { anthropicBeta: 'x-beta' });
    const [url, init] = call();
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.body).toBe('{"raw":true}');
    expect(init.headers).toMatchObject({ 'x-api-key': 'sk-ant', 'anthropic-version': '2023-06-01', 'anthropic-beta': 'x-beta' });
    expect(init.headers).not.toHaveProperty('authorization');
  });

  it('an OAuth token goes as a bearer, with the Claude Code system block and the oauth beta merged into the caller beta', async () => {
    await postAnthropicMessages({ mode: 'oauth', accessToken: 'oat' } as never, parsed, 'ignored', { anthropicBeta: 'caller-beta', anthropicVersion: '2024-01-01' });
    const [, init] = call();
    expect(init.headers).toMatchObject({
      authorization: 'Bearer oat',
      'anthropic-version': '2024-01-01',
      'anthropic-beta': `caller-beta,${ANTHROPIC_OAUTH_BETA}`,
    });
    expect(init.body).not.toBe('ignored');
    expect(JSON.parse(init.body).model).toBe('claude');
  });

  it('an OAuth token with no caller beta sends only the oauth beta', async () => {
    await postAnthropicMessages({ mode: 'oauth', accessToken: 'oat' } as never, parsed, '', {});
    expect(call()[1].headers['anthropic-beta']).toBe(ANTHROPIC_OAUTH_BETA);
  });
});
