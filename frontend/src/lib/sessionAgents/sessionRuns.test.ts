// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentRun } from './sessionAgentTestkit';

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentRunsApi: api }));
const mark = vi.hoisted(() => ({ wasLeftBehind: vi.fn(async () => false), forgetRun: vi.fn() }));
vi.mock('./hostedRunMark', () => mark);

import { useOpenRunDetails, useSessionRuns } from './sessionRuns';

beforeEach(() => {
  api.list.mockReset();
  api.get.mockReset();
  mark.wasLeftBehind.mockReset().mockResolvedValue(false);
  mark.forgetRun.mockClear();
});

describe('session runs', () => {
  it('regression: a run this browser left behind reads as unresponsive at once', async () => {
    mark.wasLeftBehind.mockResolvedValue(true);
    api.list.mockResolvedValue([agentRun(), agentRun({ id: 6, status: 'succeeded' })]);
    const { result } = renderHook(() => useSessionRuns('left'));
    await waitFor(() => expect(result.current.runs?.map(({ status }) => status)).toEqual(['unresponsive', 'succeeded']));
    expect(mark.forgetRun).toHaveBeenCalledWith(6);
  });

  it('says when they could not be read', async () => {
    api.list.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useSessionRuns('down'));
    await waitFor(() => expect(result.current).toEqual({ runs: null, failed: true }));
  });

  it('reads the steps of the open runs only', async () => {
    api.list.mockResolvedValue([agentRun(), agentRun({ id: 6, status: 'succeeded' })]);
    api.get.mockResolvedValue(agentRun());
    const { result } = renderHook(() => useOpenRunDetails('open'));
    await waitFor(() => expect(result.current.map(({ id }) => id)).toEqual([7]));
    expect(api.get).not.toHaveBeenCalledWith('open', 6);
  });

  it('reads nothing for a draft session', () => {
    expect(renderHook(() => useSessionRuns(null)).result.current.runs).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
  });
});
