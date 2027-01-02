// @vitest-environment jsdom
/** What the library says before sessions are merged. */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const { bulk, unmerge } = vi.hoisted(() => ({ bulk: vi.fn(), unmerge: vi.fn() }));
vi.mock('@/lib/collectionsApi', () => ({ collectionsApi: { bulk } }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (_what: string, fallback: unknown) => () => fallback }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { unmerge }, creationSessionFoldersApi: {} }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/openedBoardHref', () => ({ openedBoardHref: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: vi.fn(), recordServerTitle: vi.fn(), invalidateRecentCanvases: vi.fn() }));

import { SessionMergeNote } from './SessionMergeNote';
import { unmergeSessions } from './useCreationLibraryActions';

const note = () => screen.getByTestId('session-merge-note').textContent;
beforeEach(() => { bulk.mockReset(); unmerge.mockReset(); });

it('regression: says that somebody will not see the merged session, before anything is merged', async () => {
  bulk.mockResolvedValue({ leftOut: [{ id: 'bob', name: 'Bob' }, { id: 'cam', name: null }] });
  render(<SessionMergeNote targetId="t" sourceIds={['a', 'b']} />);
  await waitFor(() => expect(note()).toMatch(/sessionMergeLeftOut(?!Count)/));
  expect(note()).toContain('sessionMergeStaysBehind');
  expect(bulk).toHaveBeenCalledTimes(1);
  expect(bulk).toHaveBeenCalledWith('creation-session', { action: 'merge', ids: ['t', 'a', 'b'], targetId: 't', dryRun: true });
});

it('regression: without a name to tell, it says how many', async () => {
  bulk.mockResolvedValue({ leftOut: [{ id: 'cam', name: null }] });
  render(<SessionMergeNote targetId="t" sourceIds={['a']} />);
  await waitFor(() => expect(note()).toContain('sessionMergeLeftOutCount'));
});

it('regression: when everybody will see it, only what stays behind is said; an answer that failed is not taken for that', async () => {
  bulk.mockResolvedValueOnce({ leftOut: [] });
  const { rerender } = render(<SessionMergeNote targetId="t" sourceIds={['a']} />);
  await waitFor(() => expect(note()).not.toContain('sessionReading'));
  expect(note()).not.toContain('sessionMergeLeftOut');
  bulk.mockRejectedValueOnce(new Error('offline'));
  rerender(<SessionMergeNote targetId="t" sourceIds={['b']} />);
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('sessionUnread'));
});

it('regression: several merges are taken back from the last to the first', async () => {
  await unmergeSessions('t', ['m1', 'm2']);
  expect(unmerge.mock.calls).toEqual([['t', 'm2'], ['t', 'm1']]);
});
