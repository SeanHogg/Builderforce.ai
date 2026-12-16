import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalFirstChange } from '@builderforce/local-first';
// The fixtures are the replica's own object shape (`BoardObjectsRead`), which the stage reads as `ReadinessNode`s.
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { readHeldBoardNodes } from '@/lib/pendingWork';
import { heldAppStageOf } from './canvasAppFilter';
import { useHeldBoardNodes } from './useHeldBoardNodes';

const listeners = new Set<(change?: LocalFirstChange) => void>();

vi.mock('@/lib/pendingWork', () => ({ readHeldBoardNodes: vi.fn() }));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn(async () => true) }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({
  bootedStudioRuntime: async () => ({
    store: { subscribe: (listener: (change?: LocalFirstChange) => void) => { listeners.add(listener); return () => listeners.delete(listener); } },
  }),
}));

const idea: CanvasObject = { id: 'idea-1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'idea', title: 'Dog walking for towers', stage: 'captured' } };
const app: CanvasObject = { id: 'build-1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'build', title: 'Local app', localAppKey: 'key-1', modality: 'designer' } };

const objectsChanged = (ids: string[]): LocalFirstChange => ({
  records: new Map([['canvas-object', new Set(ids)]]) as LocalFirstChange['records'],
  events: true,
  syncState: false,
});

describe('useHeldBoardNodes follows the replica', () => {
  beforeEach(() => {
    listeners.clear();
    vi.mocked(readHeldBoardNodes).mockReset();
  });

  it('regression: a commit that touches a held board drops it from the cache, so it alone is read again and its stage follows', async () => {
    let making = [idea];
    vi.mocked(readHeldBoardNodes).mockImplementation(async (ids) => ({
      nodes: new Map(ids.map((id) => [id, id === 'making' ? making : [idea]] as const)),
      failed: [],
    }));
    const { result } = renderHook(() => useHeldBoardNodes(['making', 'other'], true));
    await waitFor(() => expect(result.current.size).toBe(2));
    expect(heldAppStageOf(result.current)('making')).not.toBe('run');
    await waitFor(() => expect(listeners.size).toBe(1));

    // The app is added on the board elsewhere (another tab, a reconcile): a new object id on a held board.
    making = [idea, app];
    act(() => { for (const listener of listeners) listener(objectsChanged(['build-1'])); });

    await waitFor(() => expect(heldAppStageOf(result.current)('making')).toBe('run'));
    const calls = vi.mocked(readHeldBoardNodes).mock.calls.map(([ids]) => [...ids]);
    expect(calls[0]).toEqual(['making', 'other']);
    expect(calls.length).toBeGreaterThan(1);
  });

  it('regression: an edit of a known object re-reads only that board', async () => {
    vi.mocked(readHeldBoardNodes).mockImplementation(async (ids) => ({
      nodes: new Map(ids.map((id) => [id, [{ ...idea, id: `${id}-idea` }]] as const)),
      failed: [],
    }));
    const { result } = renderHook(() => useHeldBoardNodes(['a', 'b'], true));
    await waitFor(() => expect(result.current.size).toBe(2));
    await waitFor(() => expect(listeners.size).toBe(1));

    act(() => { for (const listener of listeners) listener(objectsChanged(['b-idea'])); });
    await waitFor(() => expect(readHeldBoardNodes).toHaveBeenCalledTimes(2));
    expect(vi.mocked(readHeldBoardNodes).mock.calls[1]![0]).toEqual(['b']);
  });

  it('regression: a change to nothing this list read re-reads nothing', async () => {
    vi.mocked(readHeldBoardNodes).mockResolvedValue({ nodes: new Map([['a', [idea]]]), failed: [] });
    const { result } = renderHook(() => useHeldBoardNodes(['a'], true));
    await waitFor(() => expect(result.current.size).toBe(1));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener({ records: new Map(), events: true, syncState: false }); });
    await new Promise((done) => setTimeout(done, 20));
    expect(readHeldBoardNodes).toHaveBeenCalledTimes(1);
  });
});
