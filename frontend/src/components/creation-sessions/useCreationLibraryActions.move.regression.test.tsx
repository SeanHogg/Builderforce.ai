/** A move to a folder went to the server alone, so a board this device holds kept the old folder, and failed offline. */
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  update: vi.fn<(boardId: string, patch: { folder?: string | null }) => Promise<object | undefined>>(),
  rest: vi.fn(async () => ({})),
  ensure: vi.fn(async () => ({ folder: { id: 'folder-1' } })),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/openedBoardHref', () => ({ openedBoardHref: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { update: world.rest }, creationSessionFoldersApi: { ensure: world.ensure } }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: world.update, recordServerTitle: vi.fn(), invalidateRecentCanvases: vi.fn() }));

import { useCreationLibraryActions } from './useCreationLibraryActions';

const actions = () => renderHook(() => useCreationLibraryActions({ status: 'active', reload: vi.fn(), reloadFolders: vi.fn(), clearSelection: vi.fn() })).result.current;

beforeEach(() => { vi.clearAllMocks(); });

it('regression: moving a board the device holds is saved on the device, with no request', async () => {
  world.update.mockResolvedValue(undefined);
  await actions().move('held', 'Plans');
  expect(world.update).toHaveBeenCalledWith('held', { folder: 'Plans' });
  expect(world.ensure).not.toHaveBeenCalled();
  expect(world.rest).not.toHaveBeenCalled();
});

it('asks the server for a board whose folder is its to change', async () => {
  world.update.mockResolvedValue({});
  await actions().move('elsewhere', 'Plans');
  expect(world.rest).toHaveBeenCalledWith('elsewhere', { folderId: 'folder-1' });
});
