import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// The fixtures are the replica's own object shape (`BoardObjectsRead`), which the stage reads as `ReadinessNode`s.
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { readHeldBoardNodes } from '@/lib/pendingWork';
import { reportBackgroundFailure } from '@/lib/reportError';
import { heldAppStageOf } from './canvasAppFilter';
import { useHeldBoardNodes, useRowsAtAppStage } from './useHeldBoardNodes';

vi.mock('@/lib/pendingWork', () => ({ readHeldBoardNodes: vi.fn() }));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn(async () => true) }));

const idea: CanvasObject = { id: 'idea-1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'idea', title: 'Dog walking for towers', stage: 'captured' } };
const app: CanvasObject = { id: 'build-1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'build', title: 'Local app', localAppKey: 'key-1', modality: 'designer' } };

describe('useHeldBoardNodes', () => {
  beforeEach(() => {
    vi.mocked(readHeldBoardNodes).mockReset();
    vi.mocked(reportBackgroundFailure).mockClear();
  });

  it('regression: reads nothing while disabled', async () => {
    const { result } = renderHook(() => useHeldBoardNodes(['a', 'b'], false));
    await Promise.resolve();
    expect(readHeldBoardNodes).not.toHaveBeenCalled();
    expect(result.current.size).toBe(0);
  });

  it('regression: one failed board is reported on its own, and the other boards still stage', async () => {
    vi.mocked(readHeldBoardNodes).mockResolvedValue({
      nodes: new Map([['running', [idea, app]]]),
      failed: [{ boardId: 'broken', error: new Error('record unreadable') }],
    });
    const { result } = renderHook(() => useHeldBoardNodes(['running', 'broken', 'not-held'], true));

    await waitFor(() => expect(result.current.get('running')).toEqual([idea, app]));
    expect(heldAppStageOf(result.current)('running')).toBe('run');
    expect(heldAppStageOf(result.current)('broken')).toBe('make');
    expect(readHeldBoardNodes).toHaveBeenCalledTimes(1);
    expect(reportBackgroundFailure).toHaveBeenCalledTimes(1);
    expect(reportBackgroundFailure).toHaveBeenCalledWith(expect.objectContaining({ title: 'HeldBoardNodesFailed', message: 'broken: record unreadable' }));
    // The failure is final for this list: the state change after the read does not re-read it in a loop.
    await new Promise((done) => setTimeout(done, 20));
    expect(readHeldBoardNodes).toHaveBeenCalledTimes(1);
  });

  it('regression: a read that fails outright reports every board and stages none', async () => {
    vi.mocked(readHeldBoardNodes).mockRejectedValue(new Error('replica closed'));
    const { result } = renderHook(() => useHeldBoardNodes(['a', 'b'], true));
    await waitFor(() => expect(reportBackgroundFailure).toHaveBeenCalledTimes(2));
    expect(result.current.size).toBe(0);
  });

  it('regression: paging in more rows reads only the new ids', async () => {
    vi.mocked(readHeldBoardNodes).mockImplementation(async (ids) => ({ nodes: new Map(ids.map((id) => [id, [idea]] as const)), failed: [] }));
    const { result, rerender } = renderHook(({ ids }) => useHeldBoardNodes(ids, true), { initialProps: { ids: ['a', 'b'] } });
    await waitFor(() => expect(result.current.size).toBe(2));

    rerender({ ids: ['a', 'b', 'c'] });
    await waitFor(() => expect(result.current.size).toBe(3));
    expect(vi.mocked(readHeldBoardNodes).mock.calls.map(([ids]) => [...ids])).toEqual([['a', 'b'], ['c']]);
  });
});

/** The library panel's wiring (`CreationLibraryPanel` → `useRowsAtAppStage`): held objects feed the stage filter. */
describe('useRowsAtAppStage', () => {
  const rows = [
    { sessionId: 'running', title: 'Running app' },
    { sessionId: 'making', title: 'App in the works' },
    { sessionId: 'not-held', title: 'Server-only board' },
    { sessionId: null, title: 'No board yet' },
  ];

  beforeEach(() => {
    vi.mocked(readHeldBoardNodes).mockReset();
    vi.mocked(reportBackgroundFailure).mockClear();
    vi.mocked(readHeldBoardNodes).mockResolvedValue({
      nodes: new Map([['running', [idea, app]], ['making', [idea]]]),
      failed: [],
    });
  });

  it('regression: a held running board lists under Live, read from its own objects', async () => {
    const { result } = renderHook(() => useRowsAtAppStage(rows, 'live'));
    await waitFor(() => expect(result.current.map((row) => row.sessionId)).toEqual(['running']));
    expect(readHeldBoardNodes).toHaveBeenCalledWith(['making', 'not-held', 'running']);
  });

  it('regression: Making keeps the boards that are not running, held or not', async () => {
    const { result } = renderHook(() => useRowsAtAppStage(rows, 'making'));
    await waitFor(() => expect(result.current.map((row) => row.sessionId)).toEqual(['making', 'not-held', null]));
  });

  it('regression: a server row reporting frontier run lists under Live on a device that does not hold it', async () => {
    vi.mocked(readHeldBoardNodes).mockResolvedValue({ nodes: new Map(), failed: [] });
    const reported = [{ sessionId: 'elsewhere', frontier: 'run' as const }, { sessionId: 'old-save' }];
    const { result } = renderHook(() => useRowsAtAppStage(reported, 'live'));
    await waitFor(() => expect(readHeldBoardNodes).toHaveBeenCalled());
    expect(result.current.map((row) => row.sessionId)).toEqual(['elsewhere']);
  });

  it('regression: a server row with no frontier yet (saved before it was reported) lists under Making', async () => {
    vi.mocked(readHeldBoardNodes).mockResolvedValue({ nodes: new Map(), failed: [] });
    const reported = [{ sessionId: 'elsewhere', frontier: 'run' as const }, { sessionId: 'old-save' }, { sessionId: 'null-save', frontier: null }];
    const { result } = renderHook(() => useRowsAtAppStage(reported, 'making'));
    await waitFor(() => expect(readHeldBoardNodes).toHaveBeenCalled());
    expect(result.current.map((row) => row.sessionId)).toEqual(['old-save', 'null-save']);
  });

  it('regression: a held board is staged from its own objects, over a stale frontier its server row reports', async () => {
    // The server copy still says Live; this device holds the board, and it is back to an idea alone.
    const stale = [{ sessionId: 'making', frontier: 'run' as const }];
    const { result } = renderHook(() => useRowsAtAppStage(stale, 'making'));
    await waitFor(() => expect(readHeldBoardNodes).toHaveBeenCalled());
    await waitFor(() => expect(result.current.map((row) => row.sessionId)).toEqual(['making']));
    const live = renderHook(() => useRowsAtAppStage(stale, 'live'));
    await waitFor(() => expect(live.result.current).toEqual([]));
  });

  it('regression: All lists every row and reads nothing', async () => {
    const { result } = renderHook(() => useRowsAtAppStage(rows, 'all'));
    await Promise.resolve();
    expect(result.current).toEqual(rows);
    expect(readHeldBoardNodes).not.toHaveBeenCalled();
  });
});
