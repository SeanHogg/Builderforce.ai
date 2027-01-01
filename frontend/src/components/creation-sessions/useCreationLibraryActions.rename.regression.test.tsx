/** A rename in the library went to the server alone, so a board this device holds kept, and later sent, the old name. */
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  update: vi.fn<(boardId: string, patch: { title?: string }) => Promise<{ title?: string } | undefined>>(),
  rest: vi.fn<(boardId: string, patch: { title?: string }) => Promise<unknown>>(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/openedBoardHref', () => ({ openedBoardHref: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { update: world.rest }, creationSessionFoldersApi: {} }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: world.update, recordServerTitle: vi.fn(async () => undefined), invalidateRecentCanvases: vi.fn() }));

import { useToast } from '@/components/ToastProvider';
import { ApiRequestError } from '@/lib/apiClient';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { useCreationLibraryActions } from './useCreationLibraryActions';

const reload = vi.fn();
const actions = () => renderHook(() => useCreationLibraryActions({ status: 'active', reload, reloadFolders: vi.fn(), clearSelection: vi.fn() })).result.current;

beforeEach(() => {
  reload.mockReset();
  world.update.mockReset().mockResolvedValue(undefined);
  world.rest.mockReset().mockResolvedValue({ title: 'Named' });
});

it('regression: renames a board the device holds on the device', async () => {
  await actions().rename('held', 'Named');
  expect(world.update).toHaveBeenCalledWith('held', { title: 'Named' });
  expect(world.rest).not.toHaveBeenCalled();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('regression: a default name typed in the library leaves the board its name, and says so', async () => {
  const { info } = renderHook(useToast).result.current;
  vi.mocked(info).mockClear();
  await actions().rename('held', 'Untitled session');
  expect(world.update).not.toHaveBeenCalled();
  expect(vi.mocked(info).mock.calls).toEqual([['sessions.nameKept Untitled session']]);
});

it.each([
  ['refuses', new ApiRequestError('Session not found or not editable', 404)],
  ['never answers for', new ApiTransportError('offline', '/api/creation-sessions/elsewhere', 'PATCH')],
])('a name the server %s still rejects to the editor, and nothing is read again', async (_what, refusal) => {
  world.update.mockResolvedValue({});
  world.rest.mockRejectedValue(refusal);
  await expect(actions().rename('elsewhere', 'Named')).rejects.toBe(refusal);
  expect(reload).not.toHaveBeenCalled();
});
