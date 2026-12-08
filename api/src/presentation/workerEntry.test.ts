import { describe, expect, it, vi } from 'vitest';
import { fatalFetchResponse, handleEmailMessage, preflightResponse } from './workerEntry';

vi.mock('../application/workflow/inboundEmail', () => ({ handleInboundEmail: vi.fn(async () => ({ ok: true })) }));

const ctx = () => ({ waitUntil: vi.fn() }) as unknown as ExecutionContext;
const env = (cors?: string) => ({ CORS_ORIGINS: cors }) as never;

describe('preflightResponse', () => {
  it('answers 204 with the allow headers for an allowed origin, and 403 for a refused one', () => {
    const allowed = preflightResponse(new Request('https://api.example.com/api/x', { method: 'OPTIONS', headers: { Origin: 'https://builderforce.ai' } }), env('https://builderforce.ai'), ctx());
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('https://builderforce.ai');
    expect(allowed.headers.get('Access-Control-Max-Age')).toBe('86400');
    expect(allowed.headers.get('Vary')).toBe('Origin');

    const refused = preflightResponse(new Request('https://api.example.com/api/x', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env('https://builderforce.ai'), ctx());
    expect(refused.status).toBe(403);
  });
});

describe('fatalFetchResponse', () => {
  it('regression: an escaped throw is a readable JSON 500 and the report is handed to waitUntil, not awaited', async () => {
    const c = ctx();
    const res = fatalFetchResponse(new Error('boom'), new Request('https://api.example.com/api/x', { headers: { Origin: 'https://builderforce.ai' } }), env('https://builderforce.ai'), c);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'boom' });
    expect(res.headers.get('Content-Type')).toBe('application/json');
    expect(res.headers.get('Access-Control-Expose-Headers')).toBe('x-request-id');
    expect((c.waitUntil as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
  });
});

describe('handleEmailMessage', () => {
  it('reads the raw body and dispatches the inbound-email trigger inside waitUntil', async () => {
    const { handleInboundEmail } = await import('../application/workflow/inboundEmail');
    const pending: Promise<unknown>[] = [];
    const c = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } } as unknown as ExecutionContext;
    await handleEmailMessage({ from: 'a@x.test', to: 'tok@in.test', headers: { get: () => 'Subject' }, raw: new Blob(['hello']).stream() }, env(), c);
    await Promise.all(pending);
    expect(handleInboundEmail).toHaveBeenCalledWith(expect.anything(), { to: 'tok@in.test', from: 'a@x.test', subject: 'Subject', text: 'hello' });
  });
});
