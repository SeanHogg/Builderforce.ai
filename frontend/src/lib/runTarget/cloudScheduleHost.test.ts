import { afterEach, describe, expect, it, vi } from 'vitest';
import { createManifestScheduler, type AppManifest } from '@seanhogg/builderforce-webcontainers/app';
import {
  cloudScheduledRun, cloudScheduleHost, enterCloudScheduledRun, publishCloudSchedule, resetCloudScheduledRun,
  runCloudScheduleDue, type ScheduleCursorStore,
} from './cloudScheduleHost';

function memoryStore(initial: Record<string, number> = {}) {
  const saved: Array<Record<string, number>> = [];
  const store: ScheduleCursorStore & { saved: typeof saved } = {
    saved,
    load: vi.fn(async () => ({ ...initial })),
    save: vi.fn(async (cursors: Record<string, number>) => { saved.push({ ...cursors }); }),
  };
  return store;
}

const HOURLY = { nightly: { schedule: '0 * * * *', run: { service: 'worker', command: 'node job.js' } } } as unknown as NonNullable<AppManifest['jobs']>;

afterEach(() => resetCloudScheduledRun());

describe('cloudScheduleHost', () => {
  it('loads the cursors before the scheduler reads them, and holds the lease from the start', async () => {
    const store = memoryStore({ a: 5 });
    const host = await cloudScheduleHost({ store, onError: vi.fn() });
    expect(store.load).toHaveBeenCalledTimes(1);
    expect(host.cursors.read('a')).toBe(5);
    expect(host.cursors.read('missing')).toBeUndefined();
    expect(host.lease.state).toEqual({ kind: 'owner', fencingToken: 1 });
    expect(host.lease.assertFence(1)).toBe(true);
  });

  it('rejects when the cursors cannot be loaded — a run cannot know what is due', async () => {
    const store = memoryStore();
    store.load = vi.fn(async () => { throw new Error('403 forbidden'); });
    await expect(cloudScheduleHost({ store, onError: vi.fn() })).rejects.toThrow('403 forbidden');
  });

  it("saves every write, keeping only the cursors of the scheduler's current triggers", async () => {
    const store = memoryStore({ live: 1, stale: 2 });
    const host = await cloudScheduleHost({ store, onError: vi.fn() });
    host.cursors.read('live');
    expect(host.cursors.write('fresh', 10)).toBe(true);
    expect(host.cursors.write('live', 11)).toBe(true);
    await host.flush();
    // Coalesced: two writes in one turn, one save, as the cursors were when it ran.
    expect(store.saved).toEqual([{ live: 11, fresh: 10 }]);
  });

  it('surfaces a failed save through flush, never swallows it', async () => {
    const store = memoryStore();
    store.save = vi.fn(async () => { throw new Error('cursor save refused'); });
    const host = await cloudScheduleHost({ store, onError: vi.fn() });
    host.cursors.write('k', 1);
    await expect(host.flush()).rejects.toThrow('cursor save refused');
  });

  it('refuses writes once released, and gives up the lease', async () => {
    const host = await cloudScheduleHost({ store: memoryStore(), onError: vi.fn() });
    await host.release();
    expect(host.cursors.write('k', 1)).toBe(false);
    expect(host.lease.state.kind).toBe('owned-elsewhere');
    expect(host.lease.assertFence(1)).toBe(false);
  });

  it('drives the manifest scheduler: runDue fires a due job once and its cursor is saved', async () => {
    let clock = new Date('2026-12-10T10:00:00Z');
    const store = memoryStore();
    const host = await cloudScheduleHost({ store, onError: vi.fn(), now: () => clock });
    const job = vi.fn(async () => undefined);
    const scheduler = createManifestScheduler({ manifest: { jobs: HOURLY }, host, scope: 'p1', targets: { job } });
    // First run: the cursor's origin is now, so nothing was due yet.
    expect(await scheduler.runDue()).toBe(0);
    await host.flush();
    const [origin] = store.saved;
    expect(Object.values(origin ?? {})).toEqual([clock.getTime()]);

    // The next container: a fresh host over the saved cursors, an hour and a half later.
    clock = new Date('2026-12-10T11:30:00Z');
    const next = memoryStore(origin);
    const nextHost = await cloudScheduleHost({ store: next, onError: vi.fn(), now: () => clock });
    const again = createManifestScheduler({ manifest: { jobs: HOURLY }, host: nextHost, scope: 'p1', targets: { job } });
    expect(await again.runDue()).toBe(1);
    await nextHost.flush();
    expect(job).toHaveBeenCalledTimes(1);
    expect(Object.values(next.saved.at(-1) ?? {})).toEqual([new Date('2026-12-10T11:00:00Z').getTime()]);
  });

  it("hands a fire's failure to onError", async () => {
    let clock = new Date('2026-12-10T10:00:00Z');
    const onError = vi.fn();
    const key = await (async () => {
      const store = memoryStore();
      const host = await cloudScheduleHost({ store, onError, now: () => clock });
      createManifestScheduler({ manifest: { jobs: HOURLY }, host, scope: 'p1' });
      await host.flush();
      return store.saved[0] ?? {};
    })();
    clock = new Date('2026-12-10T11:05:00Z');
    const host = await cloudScheduleHost({ store: memoryStore(key), onError, now: () => clock });
    const scheduler = createManifestScheduler({
      manifest: { jobs: HOURLY }, host, scope: 'p1', targets: { job: async () => { throw new Error('job exploded'); } },
    });
    expect(await scheduler.runDue()).toBe(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'job exploded' }), expect.objectContaining({ id: 'job:nightly' }), expect.any(Date));
  });
});

describe('the page cloud run', () => {
  it('is an interactive tab until a scheduled run enters it', () => {
    expect(cloudScheduledRun()).toBeNull();
    enterCloudScheduledRun('session-1');
    expect(cloudScheduledRun()).toEqual({ sessionId: 'session-1' });
  });

  it('runs the published schedule, and reports none when the app has no schedule', async () => {
    expect(await runCloudScheduleDue()).toEqual({ scheduled: false, fired: 0, failures: [] });
    const unpublish = publishCloudSchedule({ runDue: async () => ({ scheduled: true, fired: 2, failures: [] }) });
    expect(await runCloudScheduleDue()).toEqual({ scheduled: true, fired: 2, failures: [] });
    unpublish();
    expect((await runCloudScheduleDue()).scheduled).toBe(false);
  });
});
