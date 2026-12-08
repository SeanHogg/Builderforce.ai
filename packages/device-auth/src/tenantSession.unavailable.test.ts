import { describe, expect, it } from 'vitest';
import { resolveEditorWorkspaceToken } from './index';

const NOW = 1_000;

function resolve(fetch: (url: string) => Promise<Response>) {
  return resolveEditorWorkspaceToken({
    baseUrl: 'https://api.example',
    tenantId: 7,
    baseToken: 'base',
    fetch: (url) => fetch(url),
    now: () => NOW,
    isCurrent: () => true,
    refreshBase: async () => null,
  });
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('resolveEditorWorkspaceToken unavailable carries why', () => {
  it('regression: a 500 answer is cause http with its status', async () => {
    const result = await resolve(async () => json({}, 500));
    expect(result).toMatchObject({ state: 'unavailable', baseToken: 'base', cause: 'http', status: 500 });
  });

  it('regression: a 404 on the neutral route AND the legacy fallback reports the fallback status', async () => {
    const urls: string[] = [];
    const result = await resolve(async (url) => { urls.push(url); return json({}, 404); });
    expect(urls).toHaveLength(2);
    expect(result).toMatchObject({ state: 'unavailable', cause: 'http', status: 404 });
  });

  it('regression: a network failure is cause network with no status', async () => {
    const result = await resolve(async () => { throw new TypeError('fetch failed'); });
    expect(result).toMatchObject({ state: 'unavailable', cause: 'network' });
    expect(result && 'status' in result).toBe(false);
  });

  it('regression: an OK answer with no usable token is cause invalid_body', async () => {
    const result = await resolve(async () => json({ nonsense: true }, 200));
    expect(result).toMatchObject({ state: 'unavailable', cause: 'invalid_body', status: 200 });
  });

  it('a minted token is unchanged', async () => {
    const result = await resolve(async () => json({ token: 't', tenantId: 7, expiresIn: 60 }));
    expect(result).toMatchObject({ state: 'minted', jwt: { token: 't', tenantId: 7 } });
  });

  it('a stale base that cannot be refreshed is cause http with the refused status', async () => {
    const result = await resolve(async () => json({}, 401));
    expect(result).toMatchObject({ state: 'unavailable', cause: 'http', status: 401 });
  });
});
