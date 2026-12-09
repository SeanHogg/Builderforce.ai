import { describe, expect, it, vi } from 'vitest';
import { createRefreshGate, REFRESH_REFUSED, type RefreshResult } from './refreshGate';

describe('regression: a refresh that passed the gate idle but was refused is kept, not lost', () => {
  const setup = (results: RefreshResult[]) => {
    let idle = true;
    const run = vi.fn(async (_notice: string): Promise<RefreshResult> => results.shift());
    const gate = createRefreshGate({ isIdle: () => idle, run, onError: vi.fn() });
    return { gate, run, setIdle: (value: boolean) => { idle = value; } };
  };

  it('re-queues a requested refresh the read-in refused, and runs it at the next idle moment', async () => {
    const { gate, run } = setup([REFRESH_REFUSED, undefined]);
    // Idle at the gate; the read-in then found a write in flight and refused.
    expect(await gate.request('news')).toBe(false);
    expect(gate.deferred()).toBe('news');
    expect(gate.flushIfIdle()).toBe(true);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    expect(gate.deferred()).toBeNull();
  });

  it('re-queues a flushed refresh that is refused again, so it keeps waiting', async () => {
    const { gate, run, setIdle } = setup([REFRESH_REFUSED, REFRESH_REFUSED, undefined]);
    setIdle(false);
    await gate.request('news');
    setIdle(true);
    expect(gate.flushIfIdle()).toBe(true);
    await vi.waitFor(() => expect(gate.deferred()).toBe('news'));
    expect(gate.flushIfIdle()).toBe(true);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(gate.deferred()).toBe('news'));
  });

  it('keeps the NEWER request when one arrived while the refused one ran', async () => {
    let idle = true;
    let release: (value: RefreshResult) => void = () => undefined;
    const gate = createRefreshGate({
      isIdle: () => idle,
      run: () => new Promise<RefreshResult>((resolve) => { release = resolve; }),
      onError: vi.fn(),
    });
    const first = gate.request('old');
    idle = false;
    await gate.request('new');
    release(REFRESH_REFUSED);
    await first;
    expect(gate.deferred()).toBe('new');
  });

  it('does not re-queue a refresh that completed', async () => {
    const { gate } = setup([undefined]);
    expect(await gate.request('news')).toBe(true);
    expect(gate.deferred()).toBeNull();
  });
});
