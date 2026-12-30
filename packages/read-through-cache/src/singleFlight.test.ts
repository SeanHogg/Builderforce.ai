import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBoundedSingleFlight, SHARED_LOAD_WAIT_MS } from './singleFlight';

/** The cache's own behaviour over this primitive is covered in `index.sharedLoad.test.ts`. */
describe('createBoundedSingleFlight', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const never = <T>() => new Promise<T>(() => undefined);

  it('shares one load per key and holds nothing once it settles', async () => {
    const flights = createBoundedSingleFlight();
    const load = vi.fn(async () => 1);
    expect(await Promise.all([flights.run('a', load), flights.run('a', load), flights.run('b', load)])).toEqual([1, 1, 1]);
    expect(load).toHaveBeenCalledTimes(2);
    await flights.run('a', load);
    expect(load).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: `waitMs` sets the bound at which a dead load is replaced', async () => {
    const flights = createBoundedSingleFlight();
    void flights.run('k', () => never<string>(), { waitMs: 30_000 });
    const own = vi.fn(async () => 'own');
    const waiter = flights.run('k', own, { waitMs: 30_000 });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(own).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await waiter).toBe('own');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { waitMs: 10_000, starts: [0, 10, 30, 70, 110], why: 'patience doubles with each replacement up to 40 s' },
    { waitMs: 25_000, starts: [0, 25, 65, 105, 145], why: 'the 40 s ceiling cuts a doubling short' },
    { waitMs: 60_000, starts: [0, 60, 120, 180, 240], why: 'a bound above the ceiling never backs off' },
  ])('regression: with a bound of $waitMs ms, $why', async ({ waitMs, starts }) => {
    const flights = createBoundedSingleFlight();
    const begun = Date.now();
    const startedAtSeconds: number[] = [];
    const dead = () => {
      startedAtSeconds.push((Date.now() - begun) / 1_000);
      return never<string>();
    };
    // Each expiry turns one waiter into the owner of the next dead load.
    for (let i = 0; i < 5; i++) void flights.run('k', dead, { waitMs });
    await vi.advanceTimersByTimeAsync(300_000);
    expect(startedAtSeconds).toEqual(starts);
    expect(vi.getTimerCount()).toBe(0);
  });

  /** An overdue load, its running replacement, and a caller waiting on both. */
  async function replaced() {
    const flights = createBoundedSingleFlight();
    const settle: Array<{ resolve: (value: string) => void; reject: (error: Error) => void }> = [];
    const load = vi.fn(() => new Promise<string>((resolve, reject) => { settle.push({ resolve, reject }); }));
    const first = flights.run('k', load);
    const second = flights.run('k', load);
    const waiter = flights.run('k', load);
    await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS);
    expect(load).toHaveBeenCalledTimes(2);
    return { overdue: settle[0]!, replacement: settle[1]!, load, first, second, waiter };
  }

  it('regression: an overdue load that fails does not fail the waiters of its healthy replacement', async () => {
    const { overdue, replacement, load, first, second, waiter } = await replaced();
    const firstFails = expect(first).rejects.toThrow('overdue');
    overdue.reject(new Error('overdue'));
    await firstFails;
    replacement.resolve('healthy');
    expect(await Promise.all([second, waiter])).toEqual(['healthy', 'healthy']);
    expect(load).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the newest load failing fails its waiters, even while the overdue one is pending', async () => {
    const { replacement, second, waiter } = await replaced();
    const bothFail = Promise.all([
      expect(second).rejects.toThrow('source down'),
      expect(waiter).rejects.toThrow('source down'),
    ]);
    replacement.reject(new Error('source down'));
    await bothFail;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a value found by `recheck` after an expired wait answers instead of another load', async () => {
    const flights = createBoundedSingleFlight();
    void flights.run('k', () => never<string>());
    const own = vi.fn(async () => 'own');
    const waiter = flights.run('k', own, { recheck: () => ({ value: 'stored' }) });
    await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS);
    expect(await waiter).toBe('stored');
    expect(own).not.toHaveBeenCalled();
  });

  it('a load forgotten while it runs is not joined, is not current, and does not end the newer one', async () => {
    const flights = createBoundedSingleFlight();
    const finish: Array<() => void> = [];
    const current: boolean[] = [];
    const load = (value: string) => () => flights.run('k', async (flight) => {
      await new Promise<void>((resolve) => { finish.push(resolve); });
      current.push(flight.isCurrent());
      return value;
    });
    const first = load('old')();
    flights.forget('k');
    // Both are first loads of their key, so only their identity tells them apart.
    const second = load('new')();
    finish[0]!();
    expect(await first).toBe('old');
    const joiner = load('unused')();
    finish[1]!();
    expect(await Promise.all([second, joiner])).toEqual(['new', 'new']);
    expect(current).toEqual([false, true]);
  });
});
