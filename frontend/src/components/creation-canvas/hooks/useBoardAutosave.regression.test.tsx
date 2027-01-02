import type { ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';

/* regression: an edit still waiting out the debounce was lost when its board closed, and a save that failed only passed by in the pill. */

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: report }));

import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { BoardProblemsProvider, useBoardProblems } from '../worldBoard/boardProblems';
import { useBoardAutosave } from './useBoardAutosave';

const card = (x: number): CanvasObject => ({ id: 'note', type: 'creation', position: { x, y: 0 }, data: { kind: 'file', title: 'Note' } });
const commit = vi.fn(async (_state: { board: { nodes: readonly CanvasObject[] } }) => ({ written: 1, deleted: 0, conflicts: [], versions: {}, merged: {} }));
const ensureBoardSession = vi.fn(async () => ({ commit }));
const lastSavedGraphRef = { current: '' };
const boardState = { hydratedRef: { current: true }, lastSavedGraphRef, viewportRef: { current: undefined }, t: (key: string) => key } as never;
const message = { id: 'm1', clientMessageId: 'm1', messageRole: 'user', body: 'Hello', createdAt: '2026-11-24T12:00:00.000Z' };
const EDITOR = { canEdit: true }, VIEWER = { canEdit: false };
/** One list for every render, as the board's own. */
const NO_EDGES: never[] = [];

/** A board open with one card at 0, saved; `move` is an edit of it, `say` a message in its conversation. */
async function openBoard(session = EDITOR) {
  let nodes = [card(0)];
  let sessionState = { timeline: [] } as never;
  let onScreen = true;
  let edges = NO_EDGES;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <BoardOnScreenProvider onScreen={onScreen}>
      <CanvasTestValues board={{ nodes, edges } as never} boardState={boardState} session={session} sessionState={sessionState}>
        <BoardProblemsProvider>{children}</BoardProblemsProvider>
      </CanvasTestValues>
    </BoardOnScreenProvider>
  );
  const page = renderHook(() => { useBoardAutosave({ ensureBoardSession } as never); return useBoardProblems(); }, { wrapper });
  await act(() => vi.advanceTimersByTimeAsync(300));
  commit.mockClear();
  return {
    ...page,
    move: (x: number) => { nodes = [card(x)]; page.rerender(); },
    /** The same board in new lists, as anything that maps over them leaves it. */
    redraw: () => { nodes = [...nodes]; edges = []; page.rerender(); },
    look: (at: boolean) => { onScreen = at; page.rerender(); },
    say: () => { sessionState = { timeline: [message] } as never; page.rerender(); },
  };
}
const savedAt = () => commit.mock.calls.map(([{ board }]) => board.nodes[0]!.position.x);

beforeEach(() => { vi.useFakeTimers(); lastSavedGraphRef.current = ''; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

it('regression: the last edit is saved when its board closes, once', async () => {
  const { move, unmount } = await openBoard();
  move(40);
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40]);
});

it('regression: and as soon as another session is entered, where its board stays open, once', async () => {
  const { move, look, unmount } = await openBoard();
  move(40);
  look(false);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(savedAt()).toEqual([40]);
  look(true);
  await act(() => vi.advanceTimersByTimeAsync(600));
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40]);
});

it('regression: a board drawn again with nothing new on it is not saved again, whether its save is done or under way', async () => {
  const { move, redraw, unmount } = await openBoard();
  let done = (): void => undefined;
  commit.mockImplementationOnce(() => new Promise((resolve) => { done = () => resolve({ written: 1, deleted: 0, conflicts: [], versions: {}, merged: {} }); }));
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  redraw();
  await act(() => vi.advanceTimersByTimeAsync(300));
  await act(async () => done());
  redraw();
  await act(() => vi.advanceTimersByTimeAsync(300));
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40]);
});

it('regression: an edit taken back while it is being saved is saved as well', async () => {
  const { move, unmount } = await openBoard();
  let done = (): void => undefined;
  commit.mockImplementationOnce(() => new Promise((resolve) => { done = () => resolve({ written: 1, deleted: 0, conflicts: [], versions: {}, merged: {} }); }));
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  move(0);
  await act(() => vi.advanceTimersByTimeAsync(300));
  await act(async () => done());
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40, 0]);
});

it('regression: and when the page goes, once, also if it comes back or is closed after that', async () => {
  const { move, unmount } = await openBoard();
  move(40);
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pagehide'));
  await act(() => vi.advanceTimersByTimeAsync(600));
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40]);
});

it('regression: a board that is saved sends nothing when it closes', async () => {
  const { move, unmount } = await openBoard();
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(savedAt()).toEqual([40]);
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40]);
});

it('regression: a viewer\'s screen is never saved, not when it closes either', async () => {
  const { move, unmount } = await openBoard(VIEWER);
  move(40);
  window.dispatchEvent(new Event('pagehide'));
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(ensureBoardSession).not.toHaveBeenCalled();
});

it('regression: a save that failed is said until the board is saved, and the retry sends the same edit', async () => {
  const { move, result } = await openBoard();
  commit.mockRejectedValueOnce(new Error('disk full'));
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(report).toHaveBeenCalledWith('canvasAutosave', expect.any(Error));
  expect(result.current.save?.text).toBe('noticeSaveFailed');
  act(() => result.current.save!.retry());
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(savedAt()).toEqual([40, 40]);
  expect(result.current.save).toBeNull();
});

it('regression: an edit taken back after its save failed is sent as well, the retry sends it again, and then nothing is wrong any more', async () => {
  const { move, result, unmount } = await openBoard();
  commit.mockRejectedValueOnce(new Error('disk full')).mockRejectedValueOnce(new Error('disk full'));
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  // The failed save may have been written all the same, so the board as it was is written too.
  move(0);
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(savedAt()).toEqual([40, 0]);
  expect(result.current.save?.text).toBe('noticeSaveFailed');
  act(() => result.current.save!.retry());
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(savedAt()).toEqual([40, 0, 0]);
  expect(result.current.save).toBeNull();
  // Saved now, so nothing waits for the closing.
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40, 0, 0]);
});

it('regression: an edit whose save failed is saved when its board closes', async () => {
  const { move, unmount } = await openBoard();
  commit.mockRejectedValueOnce(new Error('disk full'));
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40, 40]);
});

it('regression: a save that fails late does not take the place of a newer edit', async () => {
  const { move, unmount } = await openBoard();
  let fail = (_error: Error): void => undefined;
  commit.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  move(40);
  await act(() => vi.advanceTimersByTimeAsync(300));
  move(60);
  await act(async () => fail(new Error('disk full')));
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(savedAt()).toEqual([40, 60]);
});

it('regression: a message said just before its board closes is saved too', async () => {
  const { say, unmount } = await openBoard();
  say();
  unmount();
  await vi.advanceTimersByTimeAsync(600);
  expect(commit).toHaveBeenCalledTimes(1);
  expect(commit.mock.calls[0]![0]).toMatchObject({ timeline: [{ body: 'Hello' }] });
});
