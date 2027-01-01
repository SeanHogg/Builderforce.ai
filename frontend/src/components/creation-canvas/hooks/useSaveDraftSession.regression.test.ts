import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({ bind: vi.fn(), accepted: vi.fn(), navigate: vi.fn(), notify: vi.fn(), reported: vi.fn(), mayPush: true }));
vi.mock('@/lib/pendingWork', () => ({ bindLocalBoard: held.bind, whenBoardAccepted: held.accepted }));
vi.mock('@/lib/canvasHost', () => ({ canvasNavigate: held.navigate, canvasSurface: () => 'web' }));
vi.mock('@/lib/canvasLens', () => ({ canvasLensSessionPath: (lens: string, id: string) => `/${lens}/${id}` }));
vi.mock('@/lib/localFirst/syncPushRole', () => ({ mayPushBoards: () => held.mayPush }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ faultText: (_error: unknown, fallback: string) => fallback }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => held.reported }));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ sessionId: 'local-1', notify: held.notify, lens: 'create' }) }));

import { useSaveDraftSession } from './useSaveDraftSession';

const save = async () => {
  const claiming = vi.fn();
  const { result } = renderHook(() => useSaveDraftSession(claiming));
  await result.current('agents');
  expect(claiming.mock.calls).toEqual([[true], [false]]);
};

beforeEach(() => {
  vi.clearAllMocks();
  held.mayPush = true;
  held.bind.mockResolvedValue({ sessionId: 's9' });
  held.accepted.mockResolvedValue(true);
});

it('regression: a saved draft opens as the session it became', async () => {
  await save();
  expect(held.accepted).toHaveBeenCalledWith('s9');
  expect(held.navigate).toHaveBeenCalledExactlyOnceWith('/create/s9');
  expect(held.notify).not.toHaveBeenCalled();
});

it('regression: a draft the server did not take stays open, and says why', async () => {
  held.accepted.mockResolvedValue(false);
  await save();
  held.mayPush = false;
  await save();
  expect(held.navigate).not.toHaveBeenCalled();
  expect(held.notify).toHaveBeenCalledTimes(2);
  expect(held.notify.mock.calls[0]![0]).not.toBe(held.notify.mock.calls[1]![0]);
});

it('regression: a save that throws is reported as well as said', async () => {
  const error = new Error('offline');
  held.bind.mockRejectedValue(error);
  await save();
  expect(held.reported).toHaveBeenCalledWith(error);
  expect(held.notify).toHaveBeenCalledOnce();
});
