import { SHARED_LOAD_WAIT_MS } from '@builderforce/read-through-cache';
import { describe, expect, it, vi } from 'vitest';
import {
  MANAGED_HOST_WAKE_POLL_MS,
  wakeManagedAgentHost,
  type ManagedHostSnapshot,
  type WakeDeps,
} from './wakeManagedAgentHost';

const MANAGED = { requestId: 7, tenantId: 1, region: 'us-east' };
const env = {} as never;

/** A fake host: offline until `attachAfterPolls` loads have happened after the start. */
function harness(opts: { managed: boolean; online?: boolean; attachAfterLoads?: number; startOk?: boolean }) {
  let loads = 0;
  let clock = 1_000_000;
  const start = vi.fn(async () => (opts.startOk === false ? { ok: false as const, reason: 'boom' } : { ok: true as const }));
  const deps: Partial<WakeDeps> = {
    loadHost: async (): Promise<ManagedHostSnapshot> => {
      loads += 1;
      return {
        online: opts.online ?? (opts.attachAfterLoads != null && loads > opts.attachAfterLoads),
        managed: opts.managed ? MANAGED : null,
      };
    },
    start,
    sleep: async (ms) => { clock += ms; },
    now: () => clock,
  };
  return { deps, start };
}

let hostSeq = 100;

describe('wakeManagedAgentHost', () => {
  it('starts an offline managed host and reports it online once it attaches', async () => {
    const { deps, start } = harness({ managed: true, attachAfterLoads: 3 });
    const hostId = hostSeq++;
    expect(await wakeManagedAgentHost(env, hostId, { deps })).toEqual({ managed: true, woke: true, online: true });
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(env, MANAGED);
  });

  it('does not start an offline unmanaged host', async () => {
    const { deps, start } = harness({ managed: false });
    expect(await wakeManagedAgentHost(env, hostSeq++, { deps })).toEqual({ managed: false, woke: false, online: false });
    expect(start).not.toHaveBeenCalled();
  });

  it('does not start a managed host that is already online', async () => {
    const { deps, start } = harness({ managed: true, online: true });
    expect(await wakeManagedAgentHost(env, hostSeq++, { deps })).toEqual({ managed: true, woke: false, online: true });
    expect(start).not.toHaveBeenCalled();
  });

  it('starts the container once for a burst of concurrent dispatches', async () => {
    const { deps, start } = harness({ managed: true, attachAfterLoads: 6 });
    const hostId = hostSeq++;
    const results = await Promise.all([1, 2, 3].map(() => wakeManagedAgentHost(env, hostId, { deps })));
    expect(start).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.online)).toBe(true);
  });

  it('a later dispatch inside the marker window only waits, it does not re-start', async () => {
    const hostId = hostSeq++;
    const first = harness({ managed: true, attachAfterLoads: 99 });
    await wakeManagedAgentHost(env, hostId, { waitMs: MANAGED_HOST_WAKE_POLL_MS * 2, deps: first.deps });
    const second = harness({ managed: true, attachAfterLoads: 99 });
    const result = await wakeManagedAgentHost(env, hostId, { waitMs: MANAGED_HOST_WAKE_POLL_MS * 2, deps: second.deps });
    expect(first.start).toHaveBeenCalledTimes(1);
    expect(second.start).not.toHaveBeenCalled();
    expect(result.online).toBe(false);
  });

  it('gives up after the bounded wait when the host never attaches', async () => {
    const { deps } = harness({ managed: true, attachAfterLoads: 10_000 });
    const result = await wakeManagedAgentHost(env, hostSeq++, { waitMs: 10_000, deps });
    expect(result).toEqual({ managed: true, woke: true, online: false });
  });

  it('a failed start is not remembered, so the next dispatch retries', async () => {
    const hostId = hostSeq++;
    const failing = harness({ managed: true, startOk: false });
    expect((await wakeManagedAgentHost(env, hostId, { waitMs: 0, deps: failing.deps })).woke).toBe(false);
    const retry = harness({ managed: true, attachAfterLoads: 1 });
    expect((await wakeManagedAgentHost(env, hostId, { deps: retry.deps })).woke).toBe(true);
    expect(retry.start).toHaveBeenCalledTimes(1);
  });

  it('regression: a start left pending by a cancelled dispatch does not hold the next one, nor start twice', async () => {
    vi.useFakeTimers();
    try {
      const hostId = hostSeq++;
      const cancelled = harness({ managed: true });
      cancelled.start.mockReturnValueOnce(new Promise(() => undefined));
      void wakeManagedAgentHost(env, hostId, { deps: cancelled.deps });
      const next = harness({ managed: true, attachAfterLoads: 1 });
      const result = wakeManagedAgentHost(env, hostId, { deps: next.deps });
      await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS);
      expect(await result).toEqual({ managed: true, woke: false, online: true });
      expect(cancelled.start).toHaveBeenCalledTimes(1);
      expect(next.start).not.toHaveBeenCalled(); // the wake marker is still live
    } finally {
      vi.useRealTimers();
    }
  });

  it('regression: dispatching to a sleeping managed host starts it', async () => {
    const { deps, start } = harness({ managed: true, attachAfterLoads: 1 });
    const result = await wakeManagedAgentHost(env, hostSeq++, { deps });
    expect(start).toHaveBeenCalledTimes(1);
    expect(result.online).toBe(true);
  });
});
