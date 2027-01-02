/** Deleting from the library: a session agents work in is kept by the workspace, and the person is told so. */
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const remove = vi.hoisted(() => vi.fn<(id: string) => Promise<unknown>>());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/openedBoardHref', () => ({ openedBoardHref: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { remove }, creationSessionFoldersApi: {} }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: vi.fn(), recordServerTitle: vi.fn(), invalidateRecentCanvases: vi.fn() }));

import { useToast } from '@/components/ToastProvider';
import { ApiRequestError } from '@/lib/apiClient';
import { useCreationLibraryActions } from './useCreationLibraryActions';

const reload = vi.fn();
const actions = () => renderHook(() => useCreationLibraryActions({ status: 'active', reload, reloadFolders: vi.fn(), clearSelection: vi.fn() })).result.current;
const told = () => vi.mocked(renderHook(useToast).result.current.error);

beforeEach(() => { reload.mockReset(); remove.mockReset().mockResolvedValue(undefined); told().mockClear(); });

it('regression: one where agents run stays and says why, and the others are gone', async () => {
  remove.mockImplementation(async (id) => { if (id === 'busy') throw new ApiRequestError('running', 409, 'session_running'); });
  await actions().remove(['busy', 'idle']);
  expect(remove.mock.calls.map(([id]) => id)).toEqual(['busy', 'idle']);
  expect(told().mock.calls).toEqual([[expect.stringContaining('sessionDeleteBusy')]]);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('anything else that goes wrong is still for whoever asked', async () => {
  const refusal = new ApiRequestError('gone', 500);
  remove.mockRejectedValue(refusal);
  await expect(actions().remove(['a'])).rejects.toBe(refusal);
  expect(told()).not.toHaveBeenCalled();
});
