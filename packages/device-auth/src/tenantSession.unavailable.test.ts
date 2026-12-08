import { describe, expect, it } from 'vitest';
import { editorKeyFailure, resolveEditorWorkspaceToken } from './index';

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

  it('regression: an explicitly rejected base refresh is cause unauthorized', async () => {
    const result = await resolveEditorWorkspaceToken({
      baseUrl: 'https://api.example', tenantId: 7, baseToken: 'base',
      fetch: async () => json({}, 401), now: () => NOW, isCurrent: () => true,
      refreshBase: async () => 'rejected',
    });
    expect(result).toMatchObject({ state: 'unavailable', cause: 'unauthorized', status: 401 });
  });

  it('regression: a stale session (403 session_stale) an explicitly rejected refresh cannot renew is also unauthorized', async () => {
    const result = await resolveEditorWorkspaceToken({
      baseUrl: 'https://api.example', tenantId: 7, baseToken: 'base',
      fetch: async () => json({ code: 'session_stale' }, 403), now: () => NOW, isCurrent: () => true,
      refreshBase: async () => 'rejected',
    });
    expect(result).toMatchObject({ state: 'unavailable', cause: 'unauthorized', status: 403 });
  });

  it('editorKeyFailure maps a refusal to rejected and everything else to unreachable', () => {
    expect(editorKeyFailure({ rejected: true })).toBe('rejected');
    expect(editorKeyFailure({ rejected: false })).toBe('unreachable');
  });

  it('a 401 the refresh DOES renew mints on the second attempt', async () => {
    let calls = 0;
    const result = await resolveEditorWorkspaceToken({
      baseUrl: 'https://api.example',
      tenantId: 7,
      baseToken: 'old',
      fetch: async () => (++calls === 1 ? json({}, 401) : json({ token: 't', tenantId: 7, expiresIn: 60 })),
      now: () => NOW,
      isCurrent: () => true,
      refreshBase: async () => ({ token: 'new' }),
    });
    expect(result).toMatchObject({ state: 'minted' });
  });
});

describe('resolveEditorWorkspaceToken with a discriminated base refresh', () => {
  const withRefresh = (refreshBase: () => Promise<'rejected' | 'unreachable'>) => resolveEditorWorkspaceToken({
    baseUrl: 'https://api.example',
    tenantId: 7,
    baseToken: 'old',
    fetch: async () => json({}, 401),
    now: () => NOW,
    isCurrent: () => true,
    refreshBase,
  });

  it("regression: a refresh that finds the gateway unreachable is cause network (retry later), not unauthorized", async () => {
    const result = await withRefresh(async () => 'unreachable');
    expect(result).toMatchObject({ state: 'unavailable', baseToken: 'old', cause: 'network' });
    expect(result && 'status' in result).toBe(false);
  });

  it('regression: a refresh that finds the key rejected is cause unauthorized with the refused status', async () => {
    const result = await withRefresh(async () => 'rejected');
    expect(result).toMatchObject({ state: 'unavailable', cause: 'unauthorized', status: 401 });
  });
});

describe('resolveEditorWorkspaceToken after a successful refresh', () => {
  const refreshed = (fetch: () => Promise<Response>) => resolveEditorWorkspaceToken({
    baseUrl: 'https://api.example',
    tenantId: 7,
    baseToken: 'old',
    fetch,
    now: () => NOW,
    isCurrent: () => true,
    refreshBase: async () => ({ token: 'new' }),
  });

  it('regression: still 401 on attempt 2 after a good refresh is cause unauthorized, never "http" (retry automatically)', async () => {
    const result = await refreshed(async () => json({}, 401));
    expect(result).toMatchObject({ state: 'unavailable', baseToken: 'new', cause: 'unauthorized', status: 401 });
  });

  it('regression: still session_stale on attempt 2 after a good refresh is cause unauthorized', async () => {
    const result = await refreshed(async () => json({ code: 'session_stale' }, 403));
    expect(result).toMatchObject({ state: 'unavailable', cause: 'unauthorized', status: 403 });
  });
});
