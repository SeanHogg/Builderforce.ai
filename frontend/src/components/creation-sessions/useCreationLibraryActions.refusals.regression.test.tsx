/** What the workspace refuses to a tile is told in the person's words, and hides nothing else that went wrong. */
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ merge: vi.fn(), remove: vi.fn<(id: string) => Promise<unknown>>() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/openedBoardHref', () => ({ openedBoardHref: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: api, creationSessionFoldersApi: {} }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: vi.fn(), recordServerTitle: vi.fn(), invalidateRecentCanvases: vi.fn() }));
vi.mock('@/lib/canvas/boardsSent', () => ({ boardsAreSent: async () => true, sendAfterReturn: vi.fn() }));

import { useToast } from '@/components/ToastProvider';
import { ApiRequestError } from '@/lib/apiClient';
import { useCreationLibraryActions } from './useCreationLibraryActions';

const reload = vi.fn();
const actions = () => renderHook(() => useCreationLibraryActions({ status: 'active', reload, reloadFolders: vi.fn(), clearSelection: vi.fn() })).result.current;
const told = () => vi.mocked(renderHook(useToast).result.current.error);

beforeEach(() => {
  for (const mock of [api.merge, api.remove, reload]) mock.mockReset();
  told().mockClear();
});

it.each([
  ['session_running', 'agentWorldShell.sessionRunningProblem'],
  ['session_too_large', 'agentWorldShell.sessionTooLarge'],
  ['session_object_held', 'agentWorldShell.sessionObjectHeld'],
  ['one_we_do_not_know', 'agentWorldShell.sessionFailed'],
])('regression: a merge refused with %s says so in the person\'s words', async (code, text) => {
  api.merge.mockRejectedValue(new ApiRequestError('The words of the API', 409, code));
  await actions().merge('t', ['a']);
  expect(api.merge).toHaveBeenCalledWith('t', { sourceSessionId: 'a' }, { expectedErrors: [409] });
  expect(told().mock.calls).toEqual([[text]]);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('a merge that fails otherwise is still for whoever asked', async () => {
  const broken = new ApiRequestError('down', 500);
  api.merge.mockRejectedValue(broken);
  await expect(actions().merge('t', ['a'])).rejects.toBe(broken);
  expect(told()).not.toHaveBeenCalled();
});

it.each([[['busy', 'broken']], [['broken', 'busy']]])('regression: of %j the one that is kept is told, and the one that failed is not hidden by it', async (ids) => {
  const broken = new ApiRequestError('down', 500);
  api.remove.mockImplementation(async (id) => { throw id === 'busy' ? new ApiRequestError('running', 409, 'session_running') : broken; });
  await expect(actions().remove(ids)).rejects.toBe(broken);
  expect(told().mock.calls).toEqual([['agentWorldShell.sessionDeleteBusy']]);
});
