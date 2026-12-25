import { afterEach, describe, expect, it, vi } from 'vitest';
import { authedFetch, authedResponse } from './authedFetch';

const calls: Array<{ url: string; init: RequestInit }> = [];

function stubFetch(res: () => Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return res();
  }));
}

afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
});

describe('authedResponse', () => {
  it('answers the raw response with the bearer token', async () => {
    stubFetch(() => new Response('a,b', { status: 200 }));
    const res = await authedResponse('https://api', () => 'jwt', () => undefined)('/x');
    expect(await res.text()).toBe('a,b');
    expect((calls[0]!.init.headers as Record<string, string>)['Authorization']).toBe('Bearer jwt');
  });

  it('throws the server sentence on a refusal, as authedFetch does', async () => {
    stubFetch(() => new Response(JSON.stringify({ error: 'nope' }), { status: 422 }));
    await expect(authedResponse('https://api', () => 'jwt', () => undefined)('/x')).rejects.toThrow(/nope/);
  });

  it('regression: a role refusal keeps its code AND details, so the Model Studio reads the required role', async () => {
    const refusal = { error: "Requires at least 'developer' role, caller has 'viewer'", code: 'role_required', details: { requiredRole: 'developer' } };
    stubFetch(() => new Response(JSON.stringify(refusal), { status: 403 }));
    await expect(authedResponse('https://api', () => 'jwt', () => undefined)('/x')).rejects.toMatchObject({
      status: 403,
      code: 'role_required',
      details: { requiredRole: 'developer' },
    });
  });
});

describe('authedFetch', () => {
  it('regression: a multipart body keeps its own Content-Type (the Model Studio artifact upload)', async () => {
    stubFetch(() => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const form = new FormData();
    form.append('files', new Blob(['x']), 'model.evermind');
    await authedFetch('https://api', () => 'jwt', () => undefined)('/upload', { method: 'POST', body: form });
    expect((calls[0]!.init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });

  it('still sends JSON bodies as application/json', async () => {
    stubFetch(() => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await authedFetch('https://api', () => 'jwt', () => undefined)('/json', { method: 'POST', body: '{}' });
    expect((calls[0]!.init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });
});
