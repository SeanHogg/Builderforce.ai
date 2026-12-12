import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayOutcome, PlaySession } from './workspacePlay';
import { claimScheduledRun, runScheduledPlay, scheduledRunFrom, type ScheduledPlayDeps } from './scheduledPlay';

const SEARCH = '?play=scheduled&run=run-1';

function workforce(statuses: string[], idle: Promise<void> = Promise.resolve()) {
  return { assignments: vi.fn(() => statuses.map((status) => ({ status }))), idle: vi.fn(() => idle) };
}

function playing(outcome: PlayOutcome | undefined, started: Promise<unknown> = Promise.resolve()): PlaySession<unknown> {
  started.catch(() => undefined);
  return { played: Promise.resolve(outcome), started, cancel: vi.fn<() => void>() };
}

const launchedWith = (status: 'active' | 'review' | 'declined', wf: ReturnType<typeof workforce>): PlayOutcome =>
  ({ status, launched: { workforce: wf }, already: false }) as unknown as PlayOutcome;

function deps(session: PlaySession<unknown>, extra: Partial<ScheduledPlayDeps> = {}) {
  const report = vi.fn();
  const play = vi.fn(() => session);
  return { report, play, deps: { search: SEARCH, play, report, ...extra } satisfies ScheduledPlayDeps };
}

beforeEach(() => vi.useRealTimers());

describe('scheduledRunFrom', () => {
  it('reads play=scheduled with a run id, and nothing else', () => {
    expect(scheduledRunFrom(SEARCH)).toEqual({ runId: 'run-1' });
    expect(scheduledRunFrom('?play=scheduled')).toBeNull();
    expect(scheduledRunFrom('?run=run-1')).toBeNull();
    expect(scheduledRunFrom('')).toBeNull();
  });

  it('claims a run once per page', () => {
    expect(claimScheduledRun('claim-1')).toBe(true);
    expect(claimScheduledRun('claim-1')).toBe(false);
  });
});

describe('runScheduledPlay', () => {
  it('is a no-op without the scheduled param: no Play, no report', async () => {
    const { deps: d, play, report } = deps(playing(undefined), { search: '?foo=1' });
    expect(await runScheduledPlay(d)).toBeNull();
    expect(play).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it('plays through the one entry, waits for the workforce to go idle, and reports success', async () => {
    let release!: () => void;
    const wf = workforce(['finished', 'finished'], new Promise<void>((resolve) => { release = resolve; }));
    const { deps: d, play, report } = deps(playing(launchedWith('active', wf)));
    const done = runScheduledPlay(d);
    await vi.waitFor(() => expect(wf.idle).toHaveBeenCalled());
    expect(report).not.toHaveBeenCalled();
    release();
    expect(await done).toEqual({ status: 'succeeded', detail: 'the workforce finished 2 assignments' });
    expect(play).toHaveBeenCalledWith(expect.objectContaining({ acceptHeld: true }));
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('reports a failed assignment as a failed run', async () => {
    const { deps: d, report } = deps(playing(launchedWith('active', workforce(['finished', 'failed']))));
    await runScheduledPlay(d);
    expect(report).toHaveBeenCalledWith({ status: 'failed', detail: '1 of 2 assignments failed' });
  });

  it('reports a start that throws, with its reason', async () => {
    const { deps: d, report } = deps(playing(undefined, Promise.reject(new Error('install failed'))));
    await runScheduledPlay(d);
    expect(report).toHaveBeenCalledWith({ status: 'failed', detail: 'the run could not start: install failed' });
  });

  it('reports a Play that throws synchronously', async () => {
    const report = vi.fn();
    await runScheduledPlay({ search: SEARCH, report, play: () => { throw new Error('boom'); } });
    expect(report).toHaveBeenCalledWith({ status: 'failed', detail: 'the run failed: boom' });
  });

  it('reports blocked (failed) when the grants wait for review — never accepts them', async () => {
    const { deps: d, report } = deps(playing(launchedWith('review', workforce([]))));
    await runScheduledPlay(d);
    expect(report).toHaveBeenCalledWith({ status: 'failed', detail: expect.stringMatching(/^blocked: .*grants/) });
  });

  it('reports failure when the run does not finish before its timeout, and cancels the request', async () => {
    vi.useFakeTimers();
    const session = { played: new Promise<PlayOutcome | undefined>(() => undefined), started: Promise.resolve(), cancel: vi.fn() };
    const { deps: d, report } = deps(session, { timeoutMs: 1_000 });
    const done = runScheduledPlay(d);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await done).toEqual({ status: 'failed', detail: 'the run did not finish within 1s' });
    expect(session.cancel).toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('fires the due schedule after a Play that succeeded, and says what fired', async () => {
    const runDue = vi.fn(async () => ({ scheduled: true, fired: 2, failures: [] }));
    const { deps: d, report } = deps(playing(launchedWith('active', workforce(['finished']))), { runDue });
    await runScheduledPlay(d);
    expect(runDue).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'succeeded', detail: 'the workforce finished 1 assignment; the schedule fired 2 due triggers' });
  });

  it('keeps the Play report when the app declares no schedule', async () => {
    const runDue = vi.fn(async () => ({ scheduled: false, fired: 0, failures: [] }));
    const { deps: d, report } = deps(playing({ status: 'no-agents' } as PlayOutcome), { runDue });
    await runScheduledPlay(d);
    expect(runDue).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ status: 'succeeded', detail: 'the run started; the app declares no agents' });
  });

  it('fails the run when a scheduled fire failed', async () => {
    const runDue = vi.fn(async () => ({ scheduled: true, fired: 2, failures: ['job:nightly: exit 1'] }));
    const { deps: d, report } = deps(playing({ status: 'no-agents' } as PlayOutcome), { runDue });
    await runScheduledPlay(d);
    expect(report).toHaveBeenCalledWith({ status: 'failed', detail: expect.stringContaining('1 of 2 scheduled fires failed: job:nightly: exit 1') });
  });

  it('fails the run when the schedule cannot run (its cursors could not be saved)', async () => {
    const runDue = vi.fn(async () => { throw new Error('cursor save refused'); });
    const { deps: d, report } = deps(playing({ status: 'no-agents' } as PlayOutcome), { runDue });
    await runScheduledPlay(d);
    expect(report).toHaveBeenCalledWith({ status: 'failed', detail: expect.stringContaining('the schedule could not run: cursor save refused') });
  });

  it('fires nothing after a Play that did not succeed', async () => {
    const runDue = vi.fn(async () => ({ scheduled: true, fired: 1, failures: [] }));
    const { deps: d, report } = deps(playing(launchedWith('review', workforce([]))), { runDue });
    await runScheduledPlay(d);
    expect(runDue).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });
});
