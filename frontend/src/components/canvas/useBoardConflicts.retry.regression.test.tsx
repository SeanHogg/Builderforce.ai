import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

/* regression: a page that found its storage only at the second try never followed the board's conflicts. */

const h = vi.hoisted(() => ({ runtime: undefined as unknown, subscribe: vi.fn(() => () => undefined) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardConflicts', () => ({ listBoardConflicts: async () => [{ id: 'c1' }], resolveBoardConflict: async () => undefined }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => h.runtime }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: () => undefined }));

import { noteStudioBootedAgain } from '@/lib/localFirst/useStudioBoots';
import { useBoardConflicts } from './useBoardConflicts';

afterEach(cleanup);

it('regression: the conflicts are followed once the storage is there', async () => {
  const { result } = renderHook(() => useBoardConflicts('b1', true));
  await act(async () => undefined);
  expect(h.subscribe).not.toHaveBeenCalled();
  h.runtime = { store: { subscribe: h.subscribe }, driver: { trigger: () => undefined } };
  act(() => noteStudioBootedAgain());
  await waitFor(() => expect(result.current.conflicts).toHaveLength(1));
  expect(h.subscribe).toHaveBeenCalledTimes(1);
});
