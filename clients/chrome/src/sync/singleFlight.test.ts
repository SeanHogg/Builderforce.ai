import { describe, expect, it } from 'vitest';
import { singleFlight } from './singleFlight';

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { opened, open };
}

describe('singleFlight', () => {
  it('runs once for a lone call', async () => {
    let runs = 0;
    const flush = singleFlight(async () => { runs++; });
    await flush();
    expect(runs).toBe(1);
  });

  it('regression: two triggers at grant keep one run in flight and share one follow-up', async () => {
    const gates = [gate(), gate()];
    let started = 0;
    let concurrent = 0;
    let peak = 0;
    const flush = singleFlight(async () => {
      const mine = gates[started++]!;
      peak = Math.max(peak, ++concurrent);
      await mine.opened;
      concurrent--;
    });

    // policy subscription + session subscription + a panel flush message, all at grant
    const calls = [flush(), flush(), flush()];
    await Promise.resolve();
    expect(started).toBe(1);

    gates[0]!.open();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(started).toBe(2);
    gates[1]!.open();
    await Promise.all(calls);

    expect(started).toBe(2);
    expect(peak).toBe(1);
  });

  it('starts a fresh run after an idle period', async () => {
    let runs = 0;
    const flush = singleFlight(async () => { runs++; });
    await flush();
    await flush();
    expect(runs).toBe(2);
  });

  it('rejects the caller of a failing run and still serves the follow-up', async () => {
    const first = gate();
    let runs = 0;
    const flush = singleFlight(async () => {
      if (runs++ === 0) { await first.opened; throw new Error('boom'); }
    });
    const a = flush();
    const b = flush();
    first.open();
    await expect(a).rejects.toThrow('boom');
    await expect(b).resolves.toBeUndefined();
    expect(runs).toBe(2);
  });
});
