// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@/lib/apiClient';
import type { HostedRun, HostedRunDeps } from './runAgentInRuntime';
import { agentRun, fakeAppSession } from './sessionAgentTestkit';

const api = vi.hoisted(() => ({ list: vi.fn(), start: vi.fn(), cancel: vi.fn(), steer: vi.fn(), review: vi.fn(), get: vi.fn() }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentRunsApi: api, sessionAgentsApi: {} }));
const work = vi.hoisted(() => ({ runAgentInRuntime: vi.fn() }));
vi.mock('./runAgentInRuntime', () => work);
const runtime = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('./sessionRuntime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sessionRuntime')>()),
  runningRuntime: () => runtime.current,
  ensureRuntime: vi.fn(async () => runtime.current),
}));

import { wasLeftBehind } from './hostedRunMark';
import { saveRunResult, startFailureOf, startSessionAgent, steerSessionRun, stopSessionRun, useHostedRunId, useRunStart } from './sessionAgentHost';
import { ensureRuntime, RuntimeNotStarted } from './sessionRuntime';
import { cancelStart, useDiscardedResult, useUnsavedResult } from './tabRuns';

const APP = { projectKey: '3', siteId: null, open: () => undefined };
const brief = { canvasTool: { path: '/api/workforce/canvas-tool', agent: { id: 'manifest:content', name: 'Content', runId: 7 } } };
const hear = vi.fn(async () => undefined);
let finish: () => void;

beforeEach(() => {
  for (const call of Object.values(api)) call.mockReset();
  hear.mockClear();
  api.list.mockResolvedValue([]);
  api.start.mockResolvedValue({ run: agentRun(), brief });
  runtime.current = { id: 'web:1', session: fakeAppSession().session };
  work.runAgentInRuntime.mockReset().mockImplementation((): HostedRun => ({ hear, working: () => true, over: new Promise<void>((resolve) => { finish = resolve; }) }));
});

describe('sessionAgentHost', () => {
  it('opens the run in the app\'s runtime and hosts it until it is over, whoever still looks', async () => {
    const shown = renderHook(() => useHostedRunId('s1', 'manifest:content'));
    const started = await act(() => startSessionAgent('s1', 'manifest:content', APP));
    expect(api.start).toHaveBeenCalledWith('s1', 'manifest:content', { id: 'web:1' });
    expect(shown.result.current).toBe(7);
    shown.unmount();
    // The panel is gone; the run is still heard through this tab.
    await steerSessionRun('s1', 7, 'Shorter');
    expect(api.steer).toHaveBeenCalledWith('s1', 7, 'Shorter');
    expect(hear).toHaveBeenCalledOnce();
    finish();
    await started!.over;
    expect(renderHook(() => useHostedRunId('s1', 'manifest:content')).result.current).toBeNull();
  });

  it('says why a start was refused, and starts nothing', async () => {
    api.start.mockRejectedValue(new ApiRequestError('The app is not running.', 409, 'runtime_unavailable'));
    expect(await startSessionAgent('s2', 'a', APP)).toBeNull();
    expect(startFailureOf('s2', 'a')).toMatchObject({ code: 'runtime_unavailable' });
    expect(renderHook(() => useRunStart('s2', 'a')).result.current.phase).toBeNull();
    expect(work.runAgentInRuntime).not.toHaveBeenCalled();
  });

  it('ends a run nobody works on any more before starting a new one', async () => {
    api.list.mockResolvedValue([agentRun({ id: 5, agentRef: 'b', status: 'unresponsive' })]);
    await startSessionAgent('s3', 'b', APP);
    expect(api.cancel).toHaveBeenCalledWith('s3', 5);
    finish();
  });

  it('leaves a run another browser works on alone', async () => {
    api.list.mockResolvedValue([agentRun({ id: 6, agentRef: 'c' })]);
    await startSessionAgent('s4', 'c', APP);
    expect(api.cancel).not.toHaveBeenCalled();
    finish();
  });

  it('regression: a result the API would not store is kept, and noted, until a later try stores it', async () => {
    const save = vi.fn(async () => false);
    api.start.mockResolvedValue({ run: agentRun({ id: 42 }), brief });
    work.runAgentInRuntime.mockImplementation(({ onUnsaved }: HostedRunDeps): HostedRun => { onUnsaved!(save); return { hear, working: () => false, over: Promise.resolve() }; });
    const started = await startSessionAgent('s6', 'd', APP);
    await started!.over;
    const shown = renderHook(() => useUnsavedResult('s6', 'd'));
    expect(shown.result.current).toMatchObject({ runId: 42, saving: false });
    expect(await wasLeftBehind(42)).toBe(true);
    await act(() => saveRunResult('s6', 'd'));
    expect(shown.result.current).toMatchObject({ runId: 42, saving: false });
    save.mockResolvedValue(true);
    await act(() => saveRunResult('s6', 'd'));
    expect(shown.result.current).toBeNull();
    expect(await wasLeftBehind(42)).toBe(false);
  });

  it('regression: a result the API will never store is dropped with the reason, and its run can be replaced', async () => {
    const gone = new ApiRequestError('That run is not here.', 404, 'not_found');
    api.start.mockResolvedValue({ run: agentRun({ id: 43 }), brief });
    work.runAgentInRuntime.mockImplementation(({ onDiscarded }: HostedRunDeps): HostedRun => ({ hear, working: () => false, over: Promise.resolve().then(() => onDiscarded!(gone)) }));
    const started = await startSessionAgent('s6', 'x', APP);
    await started!.over;
    expect(renderHook(() => useUnsavedResult('s6', 'x')).result.current).toBeNull();
    const shown = renderHook(() => useDiscardedResult('s6', 'x'));
    expect(shown.result.current).toEqual({ runId: 43, error: gone });
    expect(await wasLeftBehind(43)).toBe(true);
    work.runAgentInRuntime.mockImplementation((): HostedRun => ({ hear, working: () => false, over: Promise.resolve() }));
    await act(() => startSessionAgent('s6', 'x', APP));
    expect(shown.result.current).toBeNull();
  });

  it('regression: a wait somebody gave up is no failure', async () => {
    vi.mocked(ensureRuntime).mockRejectedValueOnce(new RuntimeNotStarted('cancelled'));
    expect(await startSessionAgent('s7', 'e', APP)).toBeNull();
    expect(startFailureOf('s7', 'e')).toBeNull();
    expect(api.start).not.toHaveBeenCalled();
  });

  it('regression: an app that stopped, or a start given up, while the start got ready opens no run', async () => {
    const app = fakeAppSession();
    runtime.current = { id: 'web:2', session: app.session };
    api.list.mockImplementation(async () => { app.stop(); return []; });
    expect(await startSessionAgent('s8', 'f', APP)).toBeNull();
    expect(startFailureOf('s8', 'f')).toMatchObject({ code: 'app_failed' });

    runtime.current = { id: 'web:3', session: fakeAppSession().session };
    api.list.mockImplementation(async () => { cancelStart('s8', 'g'); return []; });
    expect(await startSessionAgent('s8', 'g', APP)).toBeNull();
    expect(startFailureOf('s8', 'g')).toBeNull();
    expect(api.start).not.toHaveBeenCalled();
  });

  it('regression: a run the API opened while its start was given up is ended, and nobody works on it', async () => {
    api.cancel.mockResolvedValue(agentRun({ id: 50, status: 'cancelled' }));
    api.start.mockImplementation(async () => { cancelStart('s9', 'h'); return { run: agentRun({ id: 50 }), brief }; });
    expect(await startSessionAgent('s9', 'h', APP)).toBeNull();
    expect(api.cancel).toHaveBeenCalledWith('s9', 50);
    expect(work.runAgentInRuntime).not.toHaveBeenCalled();
    expect(startFailureOf('s9', 'h')).toBeNull();
  });

  it('a stop the API refuses rejects', async () => {
    api.cancel.mockRejectedValue(new Error('offline'));
    await expect(stopSessionRun('s5', 9)).rejects.toThrow('offline');
  });
});
