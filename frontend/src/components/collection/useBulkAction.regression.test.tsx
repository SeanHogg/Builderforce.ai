// @vitest-environment jsdom
/** What was done to many records at once can be taken back from the message that says so, and a dry run says nothing. */
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const bulk = vi.hoisted(() => vi.fn());
vi.mock('@/lib/collectionsApi', () => ({ collectionsApi: { bulk } }));
// The real one: what is pressed here is in the message.
vi.mock('@/components/ToastProvider', (importOriginal) => importOriginal());

import { ToastProvider } from '@/components/ToastProvider';
import type { BulkEntityKey } from './descriptor';
import { useBulkAction, type BulkActionApi } from './useBulkAction';

const refetch = vi.fn(), clearSelection = vi.fn(), undoMerge = vi.fn();
let api: BulkActionApi;
const show = (entity: BulkEntityKey = 'creation-session') => {
  api = renderHook(() => useBulkAction(entity, { refetch, clearSelection, undoMerge }), { wrapper: ToastProvider }).result.current;
};
const undo = () => screen.queryByRole('button', { name: /collection\.undo$/ });
const done = (action: string, over: object = {}) => ({ action, succeeded: ['a', 'b'], skipped: [], ...over });

beforeEach(() => { for (const mock of [bulk, refetch, clearSelection, undoMerge]) mock.mockReset(); undoMerge.mockResolvedValue(undefined); });

it.each(['archive', 'delete'] as const)('regression: %s has an Undo that brings back those it was done to', async (action) => {
  show();
  bulk.mockResolvedValueOnce(done(action, { skipped: [{ id: 'c', reason: 'conflict' }] })).mockResolvedValueOnce(done('restore'));
  await act(async () => { await api.run({ action, ids: ['a', 'b', 'c'] }); });
  fireEvent.click(undo()!);
  await waitFor(() => expect(bulk).toHaveBeenLastCalledWith('creation-session', { action: 'restore', ids: ['a', 'b'] }));
  await waitFor(() => expect(refetch).toHaveBeenCalledTimes(2));
  // What the person selected since then stays selected, and an Undo has no Undo.
  expect(clearSelection).toHaveBeenCalledTimes(1);
  expect(undo()).toBeNull();
});

it('regression: a merge of several is taken back by the merges it was made of', async () => {
  show();
  bulk.mockResolvedValueOnce(done('merge', { mergeIds: ['m1', 'm2'] }));
  await act(async () => { await api.run({ action: 'merge', ids: ['t', 'a', 'b'], targetId: 't' }); });
  fireEvent.click(undo()!);
  await waitFor(() => expect(undoMerge).toHaveBeenCalledWith('t', ['m1', 'm2']));
  await waitFor(() => expect(refetch).toHaveBeenCalledTimes(2));
});

it('regression: a merge that may not be done just now is refused with the reason; a dry run is not asked about', async () => {
  const refuseMerge = vi.fn(async () => 'not sent yet'), merge = { action: 'merge', ids: ['t', 'a'], targetId: 't' } as const;
  api = renderHook(() => useBulkAction('creation-session', { refetch, clearSelection, refuseMerge }), { wrapper: ToastProvider }).result.current;
  await act(async () => { expect(await api.run({ ...merge, ids: [...merge.ids] })).toBeNull(); });
  expect(refuseMerge.mock.calls).toEqual([[['t', 'a']]]);
  expect(screen.getByRole('alert').textContent).toContain('not sent yet');
  expect(bulk).not.toHaveBeenCalled();
  bulk.mockResolvedValueOnce(done('merge', { succeeded: [] }));
  await act(async () => { await api.run({ ...merge, ids: [...merge.ids], dryRun: true }); });
  expect(refuseMerge).toHaveBeenCalledTimes(1);
});

it('regression: whoever owns the records hears which deleted ones are back', async () => {
  const cameBack = vi.fn();
  api = renderHook(() => useBulkAction('creation-session', { refetch, clearSelection, cameBack }), { wrapper: ToastProvider }).result.current;
  bulk.mockResolvedValueOnce(done('delete')).mockResolvedValueOnce(done('restore'));
  await act(async () => { await api.run({ action: 'delete', ids: ['a', 'b'] }); });
  expect(cameBack).not.toHaveBeenCalled();
  fireEvent.click(undo()!);
  await waitFor(() => expect(cameBack).toHaveBeenCalledWith(['a', 'b']));
});

it('regression: what cannot be taken back offers no Undo', async () => {
  show('workflow');
  bulk.mockResolvedValueOnce(done('delete')).mockResolvedValueOnce(done('archive'));
  await act(async () => { await api.run({ action: 'delete', ids: ['a', 'b'] }); });
  await act(async () => { await api.run({ action: 'archive', ids: ['a', 'b'] }); });
  expect(undo()).toBeNull();
});

it('regression: when nothing was done there is nothing to undo', async () => {
  show();
  bulk.mockResolvedValueOnce(done('delete', { succeeded: [], skipped: [{ id: 'a', reason: 'forbidden' }] }));
  await act(async () => { await api.run({ action: 'delete', ids: ['a'] }); });
  expect(undo()).toBeNull();
});

it('regression: an Undo the plan has no room for says so, by the record it is about', async () => {
  show();
  bulk.mockResolvedValueOnce(done('delete')).mockResolvedValueOnce(done('restore', { succeeded: ['a'], skipped: [{ id: 'b', reason: 'limit' }] }));
  await act(async () => { await api.run({ action: 'delete', ids: ['a', 'b'], labelFor: (id) => `Session ${id}` }); });
  fireEvent.click(undo()!);
  expect(await screen.findByText(/Session b: .*skipReason\.limit/)).toBeTruthy();
});

it('regression: a dry run is answered without a message, and nothing is read again', async () => {
  show();
  bulk.mockResolvedValueOnce(done('merge', { succeeded: [], leftOut: [] }));
  await act(async () => { expect(await api.run({ action: 'merge', ids: ['t', 'a'], targetId: 't', dryRun: true })).not.toBeNull(); });
  expect(screen.queryByRole('status')).toBeNull();
  expect(refetch).not.toHaveBeenCalled();
});
