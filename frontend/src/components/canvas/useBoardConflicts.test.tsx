import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SyncConflict } from '@builderforce/local-first';
import { useBoardConflicts } from './useBoardConflicts';

const waiting = [{ id: 'c1' }, { id: 'c2' }] as unknown as SyncConflict[];
vi.mock('@/domains/canvas/infrastructure/localFirst/boardConflicts', () => ({
  listBoardConflicts: async () => waiting,
  resolveBoardConflict: async () => undefined,
}));
vi.mock('@/lib/localFirst/studioRuntime', () => ({
  getStudioRuntime: async () => ({ store: { subscribe: () => () => undefined }, deviceId: 'd', driver: { trigger: () => undefined } }),
}));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: () => undefined }));

describe('useBoardConflicts', () => {
  it('regression: reads nothing and reports none once disabled, so a launcher does not keep a stale count', async () => {
    const { result, rerender } = renderHook(({ enabled }) => useBoardConflicts('b1', enabled), { initialProps: { enabled: true } });
    await waitFor(() => expect(result.current.conflicts).toHaveLength(2));
    // The dock opens: the launcher stops reading.
    await act(async () => { rerender({ enabled: false }); });
    expect(result.current.conflicts).toEqual([]);
    // Reading again starts from the store, not from the held count.
    await act(async () => { rerender({ enabled: true }); });
    await waitFor(() => expect(result.current.conflicts).toHaveLength(2));
  });
});
