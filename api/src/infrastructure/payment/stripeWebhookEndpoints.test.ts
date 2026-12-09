import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStripeWebhookEndpoints } from './stripeWebhookEndpoints';

const originalFetch = globalThis.fetch;
afterEach(() => { (globalThis as { fetch: typeof fetch }).fetch = originalFetch; });

function mockFetch(respond: (init: RequestInit) => Response) {
  const fn = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => respond(init ?? {}));
  (globalThis as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return fn;
}

describe('createStripeWebhookEndpoints.setEnabledEvents', () => {
  it('regression: sends enabled_events sorted, with an idempotency key independent of input order', async () => {
    const fn = mockFetch(() => Response.json({ id: 'we_1', url: 'u', enabled_events: ['a.b', 'c.d'] }));
    const port = createStripeWebhookEndpoints('sk_test');
    await port.setEnabledEvents('we_1', ['c.d', 'a.b']);
    await port.setEnabledEvents('we_1', ['a.b', 'c.d']);
    const first = fn.mock.calls[0]![1] as RequestInit;
    expect(first.body).toBe('enabled_events%5B%5D=a.b&enabled_events%5B%5D=c.d');
    const keyOf = (i: number) => (fn.mock.calls[i]![1]!.headers as Record<string, string>)['Idempotency-Key'];
    expect(keyOf(0)).toBe(keyOf(1));
  });

  it('regression: the idempotency key changes with the hour bucket', async () => {
    const fn = mockFetch(() => Response.json({ id: 'we_1', url: 'u', enabled_events: ['a.b'] }));
    const port = createStripeWebhookEndpoints('sk_test');
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(0);
    await port.setEnabledEvents('we_1', ['a.b']);
    now.mockReturnValue(3_600_000);
    await port.setEnabledEvents('we_1', ['a.b']);
    now.mockRestore();
    const keyOf = (i: number) => (fn.mock.calls[i]![1]!.headers as Record<string, string>)['Idempotency-Key'];
    expect(keyOf(0)).not.toBe(keyOf(1));
  });

  it('regression: reports an error when the response enabled_events differ from the request', async () => {
    mockFetch(() => Response.json({ id: 'we_1', url: 'u', enabled_events: ['a.b'] }));
    const port = createStripeWebhookEndpoints('sk_test');
    await expect(port.setEnabledEvents('we_1', ['a.b', 'c.d'])).rejects.toThrow(/differ from the request/);
  });
});

describe('createStripeWebhookEndpoints.list', () => {
  it('carries the endpoint status', async () => {
    mockFetch(() => Response.json({ data: [{ id: 'we_1', url: 'u', enabled_events: ['a.b'], status: 'disabled' }], has_more: false }));
    expect(await createStripeWebhookEndpoints('sk_test').list()).toEqual([{ id: 'we_1', url: 'u', enabledEvents: ['a.b'], status: 'disabled' }]);
  });
});
