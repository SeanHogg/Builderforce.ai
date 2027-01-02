// @vitest-environment jsdom
/** Every list of sessions names one nobody named with the same default, whichever store it came from. */
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const rows = vi.hoisted(() => ({
  drafts: [{ sessionId: 'draft-blank', title: '' }, { sessionId: 'draft-old', title: 'Untitled board' }],
  device: [{ sessionId: 'device-blank', title: '' }, { sessionId: 'device-named', title: 'Launch plan' }],
  server: [{ id: 'server-old', title: 'Untitled session', lastActivityAt: '2026-12-30T10:00:00.000Z' }],
}));

vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ hasTenant: true, tenantId: '7' }) }));
vi.mock('@/lib/localFirst/followDeviceRead', () => ({
  followDeviceRead: (read: () => Promise<void>) => ({ first: read(), stop: () => undefined }),
  keepEqual: (_previous: unknown, next: unknown) => next,
}));
vi.mock('@/lib/pendingWork', () => ({
  fetchRecentCanvases: async () => rows.server,
  listPendingDrafts: async () => rows.drafts,
  listWorkspaceBoards: async () => rows.device,
  reportStudioFailure: vi.fn(),
}));

const { useRecentBoards } = await import('./useRecentBoards');

it('regression: a session nobody named is listed with the one default name, from every store', async () => {
  const { result } = renderHook(() => useRecentBoards(null));
  await waitFor(() => expect(result.current.entries).toHaveLength(5));
  const unnamed = 'creationCanvas.untitledSession';
  expect(Object.fromEntries(result.current.entries.map((entry) => [entry.id, entry.title]))).toEqual({
    'draft-blank': unnamed, 'draft-old': unnamed, 'device-blank': unnamed, 'device-named': 'Launch plan', 'server-old': unnamed,
  });
});
