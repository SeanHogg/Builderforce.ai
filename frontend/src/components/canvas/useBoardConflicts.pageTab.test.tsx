import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useBoardConflicts } from './useBoardConflicts';

const resolved = vi.hoisted(() => [] as unknown[]);
const pageCtx = vi.hoisted(() => ({ store: { subscribe: () => () => undefined }, deviceId: 'd', tabId: 'page-tab' }));

vi.mock('@/domains/canvas/infrastructure/localFirst/boardConflicts', () => ({
  listBoardConflicts: async () => [],
  resolveBoardConflict: async (ctx: unknown) => { resolved.push(ctx); },
}));
vi.mock('@/lib/localFirst/studioRuntime', () => ({
  getStudioRuntime: async () => ({ store: pageCtx.store, deviceId: 'd', ctx: pageCtx, driver: { trigger: () => undefined } }),
}));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: () => undefined }));

describe('useBoardConflicts — a settlement is this tab\'s own write', () => {
  it('regression: settles through the page\'s write context, so its tab id stamps the settled value', async () => {
    const { result } = renderHook(() => useBoardConflicts('b1', true));
    await act(async () => { await result.current.resolve('canvas:canvas-board:b1', 'mine'); });
    expect(resolved).toEqual([pageCtx]);
    expect((resolved[0] as { tabId?: string }).tabId).toBe('page-tab');
  });
});
