import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { reportSiteRun, resetSiteRuns } from '@/lib/workspace/siteRunRegistry';
import { ensureRuntime, runningRuntime } from './sessionRuntime';
import { fakeAppSession } from './sessionAgentTestkit';

const published: RunSession[] = [];
const publish = (session: RunSession) => { published.push(session); publishActiveRun({ projectId: '7', session, declined: [], blueprint: null }); };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const session of published.splice(0)) withdrawActiveRun('7', session);
  resetSiteRuns();
  vi.useRealTimers();
});

describe('the session\'s runtime', () => {
  it('uses the app that is running, without opening it', async () => {
    publish(fakeAppSession().session);
    const open = vi.fn();
    const runtime = await ensureRuntime({ projectKey: '7', siteId: 'site', open });
    expect(runtime.id).toMatch(/^web:/);
    expect(runningRuntime('7')?.id).toBe(runtime.id);
    expect(open).not.toHaveBeenCalled();
  });

  it('a stopped app is no runtime, and a new start is a different one', () => {
    const first = fakeAppSession();
    publish(first.session);
    const { id } = runningRuntime('7')!;
    first.stop();
    expect(runningRuntime('7')).toBeNull();
    publish(fakeAppSession().session);
    expect(runningRuntime('7')!.id).not.toBe(id);
  });

  it('opens an app that is not running and waits for it', async () => {
    const open = vi.fn();
    const waiting = ensureRuntime({ projectKey: '7', siteId: 'site', open });
    expect(open).toHaveBeenCalledOnce();
    const { session } = fakeAppSession();
    publish(session);
    expect((await waiting).session).toBe(session);
  });

  it('says when the app fails to start, and when it takes too long', async () => {
    reportSiteRun('site', 'failed');
    const failed = expect(ensureRuntime({ projectKey: '7', siteId: 'site', open: vi.fn() })).rejects.toMatchObject({ code: 'app_failed' });
    await vi.advanceTimersByTimeAsync(5_000);
    await failed;
    const late = expect(ensureRuntime({ projectKey: '7', siteId: null, open: vi.fn() }, 4_000)).rejects.toMatchObject({ code: 'timed_out' });
    await vi.advanceTimersByTimeAsync(5_000);
    await late;
  });
});
