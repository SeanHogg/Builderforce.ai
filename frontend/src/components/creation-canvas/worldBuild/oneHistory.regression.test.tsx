// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { openWorldLayout, worldLayoutState } from '@/lib/canvas/worldLayoutStore';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasEditing } from '../hooks/useCanvasEditing';
import { useCanvasHistoryCheckpoint } from '../hooks/useCanvasHistoryCheckpoint';
import { CanvasTestProviders } from '../testing/CanvasTestProviders';
import { useMergedBoard } from '../testing/mergedCanvasReads';
import { changeLayout, forgetBuildHistory, setHistoryPorts } from './buildHistory';
import { leaveBuild, sayInBuild } from './worldBuildStore';

/* regression: one Undo for the person. The bar's Undo knew the board's steps alone, so after a move in Build it took back an older edit. */
const note = (id: string) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id } }) as unknown as CreationFlowNode;
const boardState = { hydratedRef: { current: true }, t: (key: string) => key, setFrameFocus: vi.fn(), setNodePanel: vi.fn(), setScopeMode: vi.fn() };
const runtime = { cardsEditable: true, nodesRef: { current: [] as CreationFlowNode[] } };
const LAMP = { kind: 'lamp', x: 1, z: 2 } as const;

let boards = 0;
function open(onScreen = true) {
  const sessionId = `s-one-history-${boards += 1}`;
  const wrapper = ({ children }: { children: ReactNode }) => <BoardOnScreenProvider onScreen={onScreen}><CanvasTestProviders sessionId={sessionId} boardState={boardState} runtime={runtime}>{children}</CanvasTestProviders></BoardOnScreenProvider>;
  const { result } = renderHook(() => { useCanvasHistoryCheckpoint(); return { editing: useCanvasEditing(), board: useMergedBoard() }; }, { wrapper });
  const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  const step = async (run: () => void) => { await act(async () => { run(); }); await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };
  return {
    wait,
    start: async () => { act(() => { result.current.board.setNodes([note('start')]); result.current.board.setEdges([]); }); await wait(); },
    ids: () => result.current.board.nodes.map((node) => node.id),
    lamps: () => Object.keys(worldLayoutState().layout.decor),
    notice: () => result.current.board.notice,
    add: (id: string) => act(() => result.current.board.setNodes((nodes) => [...nodes, note(id)])),
    lamp: (id: string) => step(() => { void changeLayout({ decor: { [id]: LAMP } }); }),
    undo: () => step(() => result.current.editing.undo()),
    redo: () => step(() => result.current.editing.redo()),
  };
}

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); openWorldLayout('someone:else'); openWorldLayout(null); });
afterEach(() => { forgetBuildHistory(); setHistoryPorts({ refused: () => undefined }); leaveBuild(); vi.useRealTimers(); });

it('regression: Undo takes back the last step, whether it was the ground\'s or the board\'s, and Redo brings them back in order', async () => {
  const canvas = open();
  await canvas.start();
  canvas.add('a'); await canvas.wait();
  await canvas.lamp('d-1');
  canvas.add('b'); await canvas.wait();

  await canvas.undo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], ['d-1']]);
  await canvas.undo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], []]);
  expect(canvas.notice()).toBe('noticeChangeUndone');
  await canvas.undo();
  expect(canvas.ids()).toEqual(['start']);

  await canvas.redo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], []]);
  await canvas.redo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], ['d-1']]);
  expect(canvas.notice()).toBe('noticeChangeRedone');
  await canvas.redo();
  expect(canvas.ids()).toEqual(['start', 'a', 'b']);
});

it('regression: an edit that has not settled yet is counted, so the ground\'s step after it goes first', async () => {
  const canvas = open();
  await canvas.start();
  canvas.add('a');
  await canvas.lamp('d-1');
  await canvas.undo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], []]);
});

it('regression: past the 50 steps the board keeps, its steps and the ground\'s still go back and come again in the order they were done', async () => {
  const canvas = open();
  await canvas.start();
  const edit = async (from: number, to: number) => { for (let i = from; i <= to; i += 1) { canvas.add(`n${i}`); await canvas.wait(); } };
  const stands = () => [canvas.ids().length - 1, canvas.lamps()];
  await edit(1, 30);
  await canvas.lamp('d-1');
  await edit(31, 60);
  await canvas.lamp('d-2');

  await canvas.undo();
  expect(stands()).toEqual([60, ['d-1']]);
  for (let i = 0; i < 30; i += 1) await canvas.undo();
  expect(stands()).toEqual([30, ['d-1']]);
  await canvas.undo();
  expect(stands()).toEqual([30, []]);
  await canvas.undo();
  expect(stands()).toEqual([29, []]);

  await canvas.redo();
  expect(stands()).toEqual([30, []]);
  await canvas.redo();
  expect(stands()).toEqual([30, ['d-1']]);
  for (let i = 0; i < 30; i += 1) await canvas.redo();
  expect(stands()).toEqual([60, ['d-1']]);
  await canvas.redo();
  expect(stands()).toEqual([60, ['d-1', 'd-2']]);
});

it('regression: a step of the ground that was taken back is not done again after a new edit of the board', async () => {
  const canvas = open();
  await canvas.start();
  await canvas.lamp('d-1');
  await canvas.undo();
  canvas.add('a');
  await canvas.redo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], []]);
});

it('regression: an edit of the board that was taken back is not done again after a new step of the ground', async () => {
  const canvas = open();
  await canvas.start();
  canvas.add('a'); await canvas.wait();
  await canvas.undo();
  await canvas.lamp('d-1');
  await canvas.redo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start'], ['d-1']]);
});

it('regression: a board that is not on screen takes back its own steps alone, and leaves the ground\'s to the one that is', async () => {
  const canvas = open(false);
  await canvas.start();
  canvas.add('a'); await canvas.wait();
  await canvas.lamp('d-1');
  await canvas.undo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start'], ['d-1']]);
  await canvas.redo();
  expect([canvas.ids(), canvas.lamps()]).toEqual([['start', 'a'], ['d-1']]);
});

it('regression: why an older step was refused is not told again of a later one', async () => {
  const canvas = open();
  await canvas.start();
  await canvas.lamp('d-1');
  sayInBuild('Overlaps another object');
  // This one cannot be taken back either, and nobody says why.
  openWorldLayout('person:workspace');
  await canvas.undo();
  expect(canvas.notice()).not.toBe('Overlaps another object');
});

it('regression: a step that cannot be taken back once Build is left says why, and no older edit goes in its place', async () => {
  const canvas = open();
  await canvas.start();
  canvas.add('a'); await canvas.wait();
  await canvas.lamp('d-1');
  setHistoryPorts({ refused: () => sayInBuild('Overlaps another object') });
  // Another ground is open now, which this person may not change.
  openWorldLayout('person:workspace');
  await canvas.undo();
  expect(canvas.ids()).toEqual(['start', 'a']);
  expect(canvas.notice()).toBe('Overlaps another object');
});
