import { describe, expect, it } from 'vitest';
import { createPushStream } from './pushStream.js';

describe('pushStream', () => {
  it('drains queued values, then ends or throws', async () => {
    const ok = createPushStream<number>();
    ok.push(1);
    ok.push(2);
    ok.end();
    const seen: number[] = [];
    for await (const v of ok.iterate()) seen.push(v);
    expect(seen).toEqual([1, 2]);

    const bad = createPushStream<number>();
    bad.push(1);
    bad.fail(new Error('boom'));
    await expect(
      (async () => {
        for await (const _ of bad.iterate()) void _;
      })(),
    ).rejects.toThrow('boom');
  });

  it('runs onClose when the consumer stops early', async () => {
    const s = createPushStream<number>();
    let closed = false;
    s.push(1);
    for await (const _ of s.iterate(() => (closed = true))) {
      void _;
      break;
    }
    expect(closed).toBe(true);
  });

  it('is generic over the item and wakes a consumer waiting on a later push', async () => {
    const s = createPushStream<{ delta: string }>();
    const seen: string[] = [];
    const consumer = (async () => {
      for await (const chunk of s.iterate()) seen.push(chunk.delta);
    })();
    await Promise.resolve();
    s.push({ delta: 'a' });
    s.push({ delta: 'b' });
    s.end();
    await consumer;
    expect(seen).toEqual(['a', 'b']);
  });

  it('does not run onClose once the producer has ended', async () => {
    const s = createPushStream<number>();
    let closed = false;
    s.push(1);
    s.end();
    for await (const _ of s.iterate(() => (closed = true))) void _;
    expect(closed).toBe(false);
  });
});
