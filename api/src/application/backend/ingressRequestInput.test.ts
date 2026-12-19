/**
 * Round 5, L9: an inbound body is capped while it is read — a declared length over the
 * cap is refused before any byte, and a streamed body is cancelled past the cap instead
 * of being buffered whole first.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { readBody } from './ingressRequestInput';

const CAP = 128 * 1024;

/** A request whose body streams `chunks` chunks of `size` bytes, counting how many were pulled. */
function streamed(chunks: number, size: number, headers: Record<string, string> = {}) {
  const pulled = { count: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled.count >= chunks) { controller.close(); return; }
      pulled.count += 1;
      controller.enqueue(new Uint8Array(size).fill(97));
    },
    cancel() { pulled.cancelled = true; },
  }, { highWaterMark: 0 }); // Count consumer reads without the stream prefetching a chunk.
  const request = new Request('https://acme.builderforce.ai/api/x', { method: 'POST', body, headers, duplex: 'half' } as RequestInit);
  return { request, pulled };
}

describe('readBody', () => {
  it('regression: a declared content-length over 128KB is refused before the body is read', async () => {
    const { request, pulled } = streamed(10, 1024, { 'content-length': String(CAP + 1) });
    expect(await readBody(request)).toEqual({ tooLarge: true });
    expect(pulled.count).toBe(0);
  });

  it('regression: an undeclared body is cancelled as soon as it passes 128KB, not read to the end', async () => {
    const { request, pulled } = streamed(1000, 16 * 1024);
    expect(await readBody(request)).toEqual({ tooLarge: true });
    expect(pulled.count).toBeLessThan(20);
    expect(pulled.cancelled).toBe(true);
  });

  it('reads a body at the cap, and parses JSON and forms as before', async () => {
    const exact = streamed(8, 16 * 1024);
    const read = await readBody(exact.request);
    expect('tooLarge' in read).toBe(false);
    const json = await readBody(new Request('https://a.b/x', { method: 'POST', body: JSON.stringify({ a: 1 }) }));
    expect(json).toMatchObject({ body: { a: 1 }, isForm: false });
    const form = await readBody(new Request('https://a.b/x', {
      method: 'POST', body: 'a=1&a=2', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    }));
    expect(form).toMatchObject({ body: { a: '2' }, formParams: [['a', '1'], ['a', '2']], isForm: true });
  });

  it('reads nothing for a GET', async () => {
    expect(await readBody(new Request('https://a.b/x'))).toEqual({ body: {}, formParams: [], rawBody: '', isForm: false });
  });
});
