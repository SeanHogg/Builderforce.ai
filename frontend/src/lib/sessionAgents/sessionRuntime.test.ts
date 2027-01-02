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

  it('regression: an app with a manifest hosts nobody while it starts or with a failed service; one that is only agents does', async () => {
    const services: Array<{ id: string; state: string }> = [{ id: 'web', state: 'starting' }];
    const { session } = fakeAppSession();
    session.services = () => services as never;
    publish(session);
    expect(runningRuntime('7', 'site')).toBeNull();
    services[0] = { id: 'web', state: 'failed' };
    expect(runningRuntime('7', 'site')).toBeNull();
    const failed = expect(ensureRuntime({ projectKey: '7', siteId: 'site', open: vi.fn() })).rejects.toMatchObject({ code: 'app_failed' });
    await vi.advanceTimersByTimeAsync(5_000);
    await failed;
    services[0] = { id: 'web', state: 'live' };
    expect(runningRuntime('7', 'site')?.session).toBe(session);
    services.length = 0;
    expect(runningRuntime('7', 'site')?.session).toBe(session);
  });

  it('regression: an app that can never run an agent is refused at once, and never opened', async () => {
    const open = vi.fn();
    await expect(ensureRuntime({ projectKey: '7', siteId: 'site', noPreview: true, open })).rejects.toMatchObject({ code: 'no_preview' });
    expect(open).not.toHaveBeenCalled();
  });

  it('regression: an app with nothing to run yet says so within seconds, unless its files were only late', async () => {
    const empty = { projectKey: '7', siteId: 'site', open: (nothingToRun?: () => void) => nothingToRun?.() };
    const refused = expect(ensureRuntime(empty)).rejects.toMatchObject({ code: 'nothing_to_run' });
    await vi.advanceTimersByTimeAsync(3_000);
    await refused;
    const late = ensureRuntime(empty);
    await vi.advanceTimersByTimeAsync(500);
    reportSiteRun('site', 'starting');
    await vi.advanceTimersByTimeAsync(5_000);
    reportSiteRun('site', 'live');
    expect((await late).id).toMatch(/^web:/);
  });

  it('regression: an app whose start ends before it is ready says so; one that is only started again does not', async () => {
    const open = vi.fn();
    const stopped = expect(ensureRuntime({ projectKey: '7', siteId: 'site', open })).rejects.toMatchObject({ code: 'app_stopped' });
    reportSiteRun('site', 'starting');
    reportSiteRun('site', 'idle');
    await vi.advanceTimersByTimeAsync(5_000);
    await stopped;
    const again = ensureRuntime({ projectKey: '7', siteId: 'site', open });
    reportSiteRun('site', 'starting');
    reportSiteRun('site', 'idle');
    await vi.advanceTimersByTimeAsync(1_500);
    reportSiteRun('site', 'starting');
    await vi.advanceTimersByTimeAsync(5_000);
    reportSiteRun('site', 'live');
    expect((await again).id).toMatch(/^web:/);
  });

  it('regression: a wait that is given up ends at once', async () => {
    const wait = new AbortController();
    const cancelled = expect(ensureRuntime({ projectKey: '7', siteId: 'site', open: vi.fn() }, undefined, wait.signal)).rejects.toMatchObject({ code: 'cancelled' });
    wait.abort();
    await cancelled;
  });

  it('regression: a copy of the card does not take the other one\'s run for its own', () => {
    const { session } = fakeAppSession();
    published.push(session);
    publishActiveRun({ projectId: '7', siteId: 'site', session, declined: [], blueprint: null });
    expect(runningRuntime('7', 'copy')).toBeNull();
    expect(runningRuntime('7', 'site')?.session).toBe(session);
  });

  it('regression: a plain app is called by its title, not by its card\'s id', () => {
    reportSiteRun('titled', 'live');
    expect(runningRuntime('7', 'titled', 'Shop')!.session.services()).toEqual([{ id: 'titled', label: 'Shop', state: 'live' }]);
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

  it('regression: an app that publishes no run is a runtime while its site is live, and another one when started again', async () => {
    const waiting = ensureRuntime({ projectKey: '7', siteId: 'site', open: vi.fn() });
    reportSiteRun('site', 'starting');
    expect(runningRuntime('7', 'site')).toBeNull();
    reportSiteRun('site', 'live');
    const runtime = await waiting;
    expect(runningRuntime('7', 'site')).toBe(runtime);
    expect(runtime.session.services()).toEqual([{ id: 'site', state: 'live' }]);
    const heard = vi.fn();
    runtime.session.onState(heard);
    reportSiteRun('site', 'idle');
    expect(heard).toHaveBeenCalledOnce();
    expect(runtime.session.stopped?.()).toBe(true);
    expect(runningRuntime('7', 'site')).toBeNull();
    reportSiteRun('site', 'live');
    expect(runtime.session.stopped?.()).toBe(true);
    expect(runningRuntime('7', 'site')!.id).not.toBe(runtime.id);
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
