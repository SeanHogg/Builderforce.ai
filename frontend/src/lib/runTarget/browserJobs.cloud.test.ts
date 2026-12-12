/**
 * The browser run's schedule on a SCHEDULED CLOUD RUN: built with the cloud ScheduleHost (cursors from the session),
 * no timers armed, and `runDue()` published for the scheduled Play — while an interactive tab keeps the tab's host.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import type { ManifestSchedulerOptions } from '@seanhogg/builderforce-webcontainers/app';

const scheduler = { invalid: [], start: vi.fn(), stop: vi.fn(), bind: vi.fn(), runDue: vi.fn(async () => 1) };
const created: ManifestSchedulerOptions[] = [];
const browserHost = { release: vi.fn(async () => undefined) };

vi.mock('@seanhogg/builderforce-webcontainers/app', () => ({
  browserScheduleHost: vi.fn(async () => browserHost),
  createJobRunner: vi.fn(() => ({ run: vi.fn(), wrap: vi.fn(), dispose: vi.fn() })),
  createManifestScheduler: vi.fn((options: ManifestSchedulerOptions) => {
    created.push(options);
    return scheduler;
  }),
  jobsIssue: vi.fn(),
}));

const api = vi.hoisted(() => ({
  cursors: vi.fn(async (_id: string): Promise<Record<string, number>> => ({})),
  saveCursors: vi.fn(async (_id: string, _cursors: Record<string, number>): Promise<void> => undefined),
}));
vi.mock('@/lib/creationSessionScheduleApi', () => ({ creationSessionScheduleApi: api }));

const { prepareBrowserSchedule } = await import('./browserJobs');
const { browserScheduleHost } = await import('@seanhogg/builderforce-webcontainers/app');
const { enterCloudScheduledRun, resetCloudScheduledRun, runCloudScheduleDue } = await import('./cloudScheduleHost');

const JOBS = { nightly: { schedule: '0 3 * * *', run: { service: 'worker', command: 'node job.js' } } };
const runtime = {} as PreviewRuntime;
const prepare = () => prepareBrowserSchedule('p1', 'production', { jobs: JOBS } as Parameters<typeof prepareBrowserSchedule>[2], runtime);

beforeEach(() => {
  created.length = 0;
  vi.clearAllMocks();
  api.cursors.mockResolvedValue({ k: 1 });
});
afterEach(() => resetCloudScheduledRun());

describe('prepareBrowserSchedule on a scheduled cloud run', () => {
  it("builds the scheduler with the cloud host over the session's cursors and arms no timers", async () => {
    enterCloudScheduledRun('session-1');
    const schedule = await prepare();
    expect(api.cursors).toHaveBeenCalledWith('session-1');
    expect(browserScheduleHost).not.toHaveBeenCalled();
    expect(created[0]?.host.cursors.read('k')).toBe(1);
    schedule.start();
    expect(scheduler.start).not.toHaveBeenCalled();
    await schedule.dispose();
  });

  it('publishes runDue: the scheduler fires its due work once, then the cursors are saved', async () => {
    enterCloudScheduledRun('session-1');
    scheduler.runDue.mockImplementationOnce(async () => {
      created[0]?.host.cursors.write('k', 2);
      return 1;
    });
    const schedule = await prepare();
    expect(await runCloudScheduleDue()).toEqual({ scheduled: true, fired: 1, failures: [] });
    expect(scheduler.runDue).toHaveBeenCalledTimes(1);
    expect(api.saveCursors).toHaveBeenCalledWith('session-1', { k: 2 });
    await schedule.dispose();
    // Disposed: the run's schedule is no longer published.
    expect((await runCloudScheduleDue()).scheduled).toBe(false);
  });

  it('rejects runDue when the cursors cannot be saved, even after a fire failed', async () => {
    enterCloudScheduledRun('session-1');
    api.saveCursors.mockRejectedValueOnce(new Error('cursor save refused'));
    scheduler.runDue.mockImplementationOnce(async () => {
      const host = created[0]?.host;
      host?.cursors.write('k', 3);
      host?.onError(new Error('exit 1'), { id: 'job:nightly' } as Parameters<NonNullable<typeof host>['onError']>[1], new Date());
      return 1;
    });
    const schedule = await prepare();
    await expect(runCloudScheduleDue()).rejects.toThrow('cursor save refused');
    await schedule.dispose();
  });
});

describe('prepareBrowserSchedule in an interactive tab', () => {
  it("keeps the tab's host, arms the timers and publishes nothing", async () => {
    const schedule = await prepare();
    expect(browserScheduleHost).toHaveBeenCalled();
    expect(api.cursors).not.toHaveBeenCalled();
    schedule.start();
    expect(scheduler.start).toHaveBeenCalledTimes(1);
    expect((await runCloudScheduleDue()).scheduled).toBe(false);
    await schedule.dispose();
  });
});
