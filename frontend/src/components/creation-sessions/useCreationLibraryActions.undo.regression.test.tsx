/** What is done to one session from its own tile can be taken back, as what the bulk bar does can. */
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ merge: vi.fn(), unmerge: vi.fn(), remove: vi.fn(), update: vi.fn() }));
const bulk = vi.hoisted(() => vi.fn());
const sent = vi.hoisted(() => ({ all: vi.fn(), after: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/openedBoardHref', () => ({ openedBoardHref: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: api, creationSessionFoldersApi: {} }));
vi.mock('@/lib/collectionsApi', () => ({ collectionsApi: { bulk } }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: vi.fn(), recordServerTitle: vi.fn(), invalidateRecentCanvases: vi.fn() }));
vi.mock('@/lib/canvas/boardsSent', () => ({ boardsAreSent: sent.all, sendAfterReturn: sent.after }));
// The real one: what is pressed here is in the message.
vi.mock('@/components/ToastProvider', (importOriginal) => importOriginal());

import { ToastProvider } from '@/components/ToastProvider';
import { useCreationLibraryActions, type CreationLibraryActions } from './useCreationLibraryActions';

const reload = vi.fn();
let actions: CreationLibraryActions;
const show = (status: 'active' | 'archived' = 'active') => {
  actions = renderHook(() => useCreationLibraryActions({ status, reload, reloadFolders: vi.fn(), clearSelection: vi.fn() }), { wrapper: ToastProvider }).result.current;
};
const undo = () => screen.queryByRole('button', { name: /collection\.undo$/ });

beforeEach(() => {
  for (const mock of [...Object.values(api), ...Object.values(sent), bulk, reload]) mock.mockReset().mockResolvedValue(undefined);
  sent.all.mockResolvedValue(true);
  bulk.mockResolvedValue({ action: 'restore', succeeded: ['a'], skipped: [] });
});

it('regression: a merge from a tile is taken back by its own id, and the list read again', async () => {
  show();
  api.merge.mockResolvedValue({ mergeId: 'm1' });
  await act(async () => { await actions.merge('t', ['a']); });
  expect(reload).toHaveBeenCalledTimes(1);
  fireEvent.click(undo()!);
  await waitFor(() => expect(api.unmerge).toHaveBeenCalledWith('t', 'm1'));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
});

it('regression: of several merges, those made before one failed can be taken back', async () => {
  show();
  const broken = new Error('no');
  api.merge.mockResolvedValueOnce({ mergeId: 'm1' }).mockRejectedValueOnce(broken);
  await act(async () => { await expect(actions.merge('t', ['a', 'b'])).rejects.toBe(broken); });
  fireEvent.click(undo()!);
  await waitFor(() => expect(api.unmerge.mock.calls).toEqual([['t', 'm1']]));
});

it('regression: nothing is merged while this device has changes of either that are not sent', async () => {
  show();
  sent.all.mockResolvedValue(false);
  await act(async () => { await actions.merge('t', ['a']); });
  expect(sent.all).toHaveBeenCalledWith(['t', 'a']);
  expect(api.merge).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('sessionUnsent');
});

it.each(['archive', 'remove'] as const)('regression: %s of one session has an Undo that brings it back', async (what) => {
  show();
  await act(async () => { await actions[what](['a']); });
  fireEvent.click(undo()!);
  await waitFor(() => expect(bulk).toHaveBeenCalledWith('creation-session', { action: 'restore', ids: ['a'] }));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
  expect(sent.after.mock.calls).toEqual(what === 'remove' ? [[['a']]] : []);
});

it('taking one out of the archive has no Undo', async () => {
  show('archived');
  await act(async () => { await actions.archive(['a']); });
  expect(api.update).toHaveBeenCalledWith('a', { status: 'active' });
  expect(undo()).toBeNull();
});
