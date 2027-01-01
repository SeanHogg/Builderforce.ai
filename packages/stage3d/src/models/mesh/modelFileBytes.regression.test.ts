// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { MODEL_LIMITS } from '../modelLimits';
import { modelFileBytes } from './modelFileBytes';

const MEGABYTE = 1024 * 1024;

it('hands over a file that is within the limit, and an empty one', async () => {
  expect([...new Uint8Array(await modelFileBytes(new Response(new Uint8Array([1, 2, 3]))))]).toEqual([1, 2, 3]);
  expect((await modelFileBytes(new Response(null))).byteLength).toBe(0);
});

it('regression: ends a download at the limit, whatever size the server names', async () => {
  const cancel = vi.fn();
  let sent = 0;
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(out) { sent += 1; out.enqueue(new Uint8Array(MEGABYTE)); },
    cancel,
  });
  await expect(modelFileBytes(new Response(body, { headers: { 'content-length': '10' } }))).rejects.toMatchObject({
    name: 'ModelRefused', code: 'too-large', detail: { limit: MODEL_LIMITS.bytes },
  });
  expect(cancel).toHaveBeenCalled();
  // A few parts may be waiting between the server and the count.
  expect(sent).toBeLessThan(MODEL_LIMITS.bytes / MEGABYTE + 10);
});

it('regression: ends a download nobody wants any more, even while nothing arrives', async () => {
  const cancel = vi.fn();
  const stopping = new AbortController();
  const reading = modelFileBytes(new Response(new ReadableStream<Uint8Array<ArrayBuffer>>({ cancel })), stopping.signal);
  stopping.abort();
  await expect(reading).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
});

it('regression: ends a download that was given up before the answer came', async () => {
  const cancel = vi.fn();
  const answer = new Response(new ReadableStream<Uint8Array<ArrayBuffer>>({ cancel }));
  await expect(modelFileBytes(answer, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
  await expect(modelFileBytes(new Response(null), AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
});
