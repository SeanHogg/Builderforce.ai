// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@/lib/apiClient';
import type { HostedRun } from './runAgentInRuntime';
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

import { startFailureOf, startSessionAgent, steerSessionRun, stopSessionRun, useHostedRunId, useRunStart } from './sessionAgentHost';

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
  work.runAgentInRuntime.mockReset().mockImplementation((): HostedRun => ({ hear, over: new Promise<void>((resolve) => { finish = resolve; }) }));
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

  it('a stop the API refuses rejects', async () => {
    api.cancel.mockRejectedValue(new Error('offline'));
    await expect(stopSessionRun('s5', 9)).rejects.toThrow('offline');
  });
});
