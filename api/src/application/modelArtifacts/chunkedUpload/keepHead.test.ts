import { describe, expect, it } from 'vitest';
import { keepHead } from './keepHead';

function streamOf(...chunks: number[][]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new Uint8Array(c));
      controller.close();
    },
  });
}

async function drain(stream: ReadableStream<Uint8Array>): Promise<number[]> {
  const out: number[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out.push(...value);
  }
}

describe('keepHead', () => {
  it('passes every byte through and keeps the first `limit` across chunk boundaries', async () => {
    const kept = keepHead(streamOf([1, 2], [3, 4, 5], [6]), 4);
    expect(await drain(kept.body)).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...kept.head()]).toEqual([1, 2, 3, 4]);
  });

  it('keeps the whole body when it is shorter than the limit', async () => {
    const kept = keepHead(streamOf([9, 8]), 10);
    await drain(kept.body);
    expect([...kept.head()]).toEqual([9, 8]);
  });

  it('keeps nothing for a zero limit', async () => {
    const kept = keepHead(streamOf([1]), 0);
    expect(await drain(kept.body)).toEqual([1]);
    expect(kept.head().byteLength).toBe(0);
  });
});
