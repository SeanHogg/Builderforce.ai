/**
 * Pass a part's body through unchanged while keeping its first bytes — part 1's head is what the
 * format validator reads at complete, and the part itself is streamed to storage, never buffered.
 * Pure (WHATWG streams only).
 */
export interface KeptHead {
  /** The same bytes as the input, to hand on. */
  body: ReadableStream<Uint8Array>;
  /** The first (at most `limit`) bytes that have passed through so far. */
  head(): Uint8Array;
}

export function keepHead(body: ReadableStream<Uint8Array>, limit: number): KeptHead {
  const head = new Uint8Array(Math.max(0, limit));
  let kept = 0;
  const tap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (kept < head.byteLength) {
        const n = Math.min(head.byteLength - kept, chunk.byteLength);
        head.set(chunk.subarray(0, n), kept);
        kept += n;
      }
      controller.enqueue(chunk);
    },
  });
  return { body: body.pipeThrough(tap), head: () => head.slice(0, kept) };
}
