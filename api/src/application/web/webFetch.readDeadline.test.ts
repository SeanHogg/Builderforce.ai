/**
 * The fetch deadline covers the BODY READ, and `readCapped` flags truncation only when bytes
 * exist beyond the cap.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ fetchPublic: vi.fn() }));
vi.mock('../../infrastructure/net/fetchPublic', () => ({ fetchPublic: (...a: unknown[]) => h.fetchPublic(...a) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { fetchWebDocument, readCapped } from './webFetch';

const bytes = (n: number): Uint8Array => new Uint8Array(n).fill(97);

function streamOf(...chunks: Uint8Array[]): Response {
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(c);
      controller.close();
    },
  }));
}

describe('regression: fetchWebDocument keeps its deadline through the body read', () => {
  beforeEach(() => { vi.useFakeTimers(); h.fetchPublic.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('aborts a body stream that never ends and clears the timer', async () => {
    h.fetchPublic.mockImplementation(async (_url: string, init: { signal: AbortSignal }) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('partial'));
          init.signal.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/plain' } });
    });

    const settled = fetchWebDocument('https://example.com/slow').then(() => null, (e: unknown) => e);
    await vi.advanceTimersByTimeAsync(15_001);
    const err = await settled;

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/timed out/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the timer after a successful read', async () => {
    h.fetchPublic.mockResolvedValue(new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } }));
    const res = await fetchWebDocument('https://example.com/ok');
    expect(res.text).toBe('hello');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('regression: readCapped flags truncation only when bytes exist beyond the cap', () => {
  it('a body exactly maxBytes long is not truncated', async () => {
    const out = await readCapped(streamOf(bytes(10)), 10);
    expect(out.text).toHaveLength(10);
    expect(out.truncated).toBe(false);
  });

  it('an exact fit split across chunks is not truncated', async () => {
    const out = await readCapped(streamOf(bytes(4), bytes(6)), 10);
    expect(out.text).toHaveLength(10);
    expect(out.truncated).toBe(false);
  });

  it('a body one byte over is truncated to the cap', async () => {
    const out = await readCapped(streamOf(bytes(11)), 10);
    expect(out.text).toHaveLength(10);
    expect(out.truncated).toBe(true);
  });

  it('regression: a body-less response is capped by UTF-8 bytes, not UTF-16 length', async () => {
    const noBody = (text: string) => ({ body: null, text: async () => text }) as unknown as Response;
    // 4 characters, 12 bytes: under a 10-byte cap it must truncate (the old `.length` check let it through).
    const over = await readCapped(noBody('€€€€'), 10);
    expect(over.truncated).toBe(true);
    expect(new TextEncoder().encode(over.text).byteLength).toBeLessThanOrEqual(10);
    const fits = await readCapped(noBody('€€€€'), 12);
    expect(fits).toEqual({ text: '€€€€', truncated: false });
  });

  it('regression: a streamed cut mid-character drops the partial character instead of a replacement char', async () => {
    const out = await readCapped(streamOf(new TextEncoder().encode('€€€€')), 10);
    expect(out).toEqual({ text: '€€€', truncated: true });
    const ascii = await readCapped(streamOf(bytes(12)), 10);
    expect(ascii.text).toHaveLength(10);
  });

  it('an extra chunk after an exact fit is truncated', async () => {
    const out = await readCapped(streamOf(bytes(10), bytes(1)), 10);
    expect(out.text).toHaveLength(10);
    expect(out.truncated).toBe(true);
  });
});
