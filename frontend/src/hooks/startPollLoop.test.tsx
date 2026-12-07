import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPollLoop, createSharedPoll } from './usePolledResource';

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('startPollLoop — the one polling engine', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: loads immediately, then once per interval, and stop() ends it', async () => {
    const load = vi.fn(async () => 1);
    const loop = startPollLoop(load, { intervalMs: 1000 });
    await advance(0);
    expect(load).toHaveBeenCalledTimes(1);
    await advance(2000);
    expect(load).toHaveBeenCalledTimes(3);
    loop.stop();
    await advance(5000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('ends itself once stopWhen accepts a result', async () => {
    const results = ['live', 'live', 'done'];
    const load = vi.fn(async () => results.shift() ?? 'done');
    startPollLoop(load, { intervalMs: 100, stopWhen: (r) => r === 'done' });
    await advance(1000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('chooses the next wait from the last result and backs off a rejection to the ceiling', async () => {
    let fail = false;
    const load = vi.fn(async () => { if (fail) throw new Error('down'); return 'fast'; });
    startPollLoop(load, { intervalMs: 1000, nextDelayMs: () => 500, maxDelayMs: 2000 });
    await advance(0);
    expect(load).toHaveBeenCalledTimes(1);
    await advance(500);
    expect(load).toHaveBeenCalledTimes(2);
    fail = true;
    await advance(500); // fails: the wait doubles from the 1000 base and is held at the 2000 ceiling
    expect(load).toHaveBeenCalledTimes(3);
    await advance(1999);
    expect(load).toHaveBeenCalledTimes(3);
    await advance(1);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('coalesces a refresh that lands on a load in flight into exactly one more load', async () => {
    const gate: { release?: () => void } = {};
    const load = vi.fn((_s: AbortSignal, ctx: { fresh: boolean }) => new Promise<boolean>((r) => { gate.release = () => r(ctx.fresh); }));
    const loop = startPollLoop(load, { intervalMs: 10_000, coalesceRefresh: true });
    await advance(0);
    void loop.refresh();
    void loop.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    gate.release?.();
    await advance(0);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1]![1]).toEqual({ fresh: true });
    gate.release?.();
    await advance(0);
    expect(load).toHaveBeenCalledTimes(2);
    loop.stop();
  });
});

describe('createSharedPoll — one loop per key', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: N subscribers of one key cost one load per tick, and the last unsubscribe stops it', async () => {
    const load = vi.fn(async (key: number) => key * 10);
    const poll = createSharedPoll<number, number>({ initial: 0, load, nextDelayMs: () => 1000 });
    const seen: number[] = [];
    const offA = poll.subscribe(3, () => seen.push(poll.get(3)));
    const offB = poll.subscribe(3, () => undefined);
    await advance(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(poll.get(3)).toBe(30);
    expect(seen).toEqual([30]);
    await advance(1000);
    expect(load).toHaveBeenCalledTimes(2);
    offA();
    await advance(1000);
    expect(load).toHaveBeenCalledTimes(3);
    offB();
    await advance(5000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(poll.get(3)).toBe(0);
  });

  it('refresh forces a fresh load for a live key only', async () => {
    const load = vi.fn(async (_k: string, o: { fresh: boolean }) => (o.fresh ? 2 : 1));
    const poll = createSharedPoll<string, number>({ initial: 0, load, nextDelayMs: () => 60_000 });
    poll.refresh('a');
    expect(load).not.toHaveBeenCalled();
    const off = poll.subscribe('a', () => undefined);
    await advance(0);
    poll.refresh('a');
    await advance(0);
    expect(poll.get('a')).toBe(2);
    off();
  });
});
