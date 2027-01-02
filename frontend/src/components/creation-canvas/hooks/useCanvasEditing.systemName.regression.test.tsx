// @vitest-environment jsdom
/** regression: a System could not be given a name. It is kept on one of its objects, as that object's content. */
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { boardFromPersistedGraph, persistedGraphFromBoard } from '@/domains/canvas/domain/canvasBoard';
import type { CreationFlowNode } from '../CreationNode';
import { CanvasTestProviders } from '../testing/CanvasTestProviders';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useMergedBoard } from '../testing/mergedCanvasReads';
import { useCanvasEditing } from './useCanvasEditing';
import { useCanvasHistoryCheckpoint } from './useCanvasHistoryCheckpoint';

const note = (id: string) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id } }) as unknown as CreationFlowNode;
const t = (key: string) => key;
const boardState = { hydratedRef: { current: true }, t, setFrameFocus: vi.fn(), setNodePanel: vi.fn(), setScopeMode: vi.fn() };

const nodesRef = { current: [] as CreationFlowNode[] };
let boards = 0;
function open() {
  const sessionId = `s-system-name-${boards += 1}`;
  const runtime = { cardsEditable: true, nodesRef, heldByOthers: new Set(['held']) };
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestProviders sessionId={sessionId} boardState={boardState} runtime={runtime}>{children}</CanvasTestProviders>;
  const { result } = renderHook(() => { useCanvasHistoryCheckpoint(); return { editing: useCanvasEditing(), board: useMergedBoard() }; }, { wrapper });
  act(() => { result.current.board.setNodes([note('a'), note('held')]); result.current.board.setEdges([]); });
  return result;
}
const namesOn = (nodes: readonly { id: string; data: Record<string, unknown> }[]) => nodes.map(({ data }) => data.systemName);

beforeEach(() => { localStorage.clear(); });

it('regression: the name is stored on the object, comes back with the board, and Undo takes it away', () => {
  vi.useFakeTimers();
  try {
    const canvas = open();
    act(() => { vi.advanceTimersByTime(1000); });
    act(() => canvas.current.editing.nameSystem('a', 'Launch'));
    const { nodes, edges } = canvas.current.board;
    expect(namesOn(nodes)).toEqual(['Launch', undefined]);
    expect(namesOn(boardFromPersistedGraph(persistedGraphFromBoard({ nodes, edges })).board.nodes)).toEqual(['Launch', undefined]);
    act(() => canvas.current.editing.undo());
    expect(namesOn(canvas.current.board.nodes)).toEqual([undefined, undefined]);
  } finally { vi.useRealTimers(); }
});

it('regression: on an object another person holds it is not stored, and it says why', () => {
  const canvas = open();
  act(() => canvas.current.editing.nameSystem('held', 'Launch'));
  expect(namesOn(canvas.current.board.nodes)).toEqual([undefined, undefined]);
  expect(canvas.current.board.notice).toBe('noticeObjectLocked');
});

it('regression: it answers whether the name was stored', () => {
  const canvas = open(), answers: boolean[] = [];
  act(() => { for (const id of ['held', 'a']) answers.push(canvas.current.editing.nameSystem(id, 'Launch')); });
  expect(answers).toEqual([false, true]);
});

it('regression: a copy of the object does not carry the name', () => {
  const canvas = open();
  act(() => canvas.current.editing.nameSystem('a', 'Launch'));
  act(() => canvas.current.editing.duplicateObjects(['a']));
  expect(namesOn(canvas.current.board.nodes)).toEqual(['Launch', undefined, undefined]);
});

describe('regression: the object that carries the name is deleted', () => {
  const join = (source: string, target: string) => ({ id: `${source}${target}`, source, target });
  /** A board of these objects, the name on the first one, every delete ready to be undone. */
  function named(ids: string[], edges: ReturnType<typeof join>[]) {
    const canvas = open();
    act(() => { canvas.current.board.setNodes(ids.map(note)); canvas.current.board.setEdges(edges); });
    act(() => canvas.current.editing.nameSystem(ids[0]!, 'Launch'));
    act(() => { vi.advanceTimersByTime(1000); });
    const shown = () => canvas.current.board.nodes.map(({ id, data }) => [id, data.systemName]);
    const remove = (...gone: string[]) => { nodesRef.current = canvas.current.board.nodes as CreationFlowNode[]; act(() => canvas.current.editing.deleteObjects(gone)); };
    return { canvas, shown, remove };
  }
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('the next object takes it in the same edit, and one Undo brings everything back', () => {
    const { canvas, shown, remove } = named(['a', 'b', 'c'], [join('a', 'b'), join('b', 'c')]);
    remove('a');
    expect(shown()).toEqual([['b', 'Launch'], ['c', undefined]]);
    act(() => canvas.current.editing.undo());
    expect(shown()).toEqual([['a', 'Launch'], ['b', undefined], ['c', undefined]]);
    expect(canvas.current.board.edges).toHaveLength(2);
  });

  it('with several deleted it goes to the first that is left, and split, to the part with the lowest id', () => {
    const several = named(['a', 'b', 'c'], [join('a', 'b'), join('b', 'c')]);
    several.remove('a', 'b');
    expect(several.shown()).toEqual([['c', 'Launch']]);
    const split = named(['a', 'c', 'b'], [join('a', 'b'), join('a', 'c')]);
    split.remove('a');
    expect(split.shown()).toEqual([['c', undefined], ['b', 'Launch']]);
  });

  it('an object another person holds is passed over', () => {
    const { shown, remove } = named(['a', 'held', 'z'], [join('a', 'held'), join('held', 'z')]);
    remove('a');
    expect(shown()).toEqual([['held', undefined], ['z', 'Launch']]);
  });
});

it('regression: who may not edit does not name one', () => {
  const setNodes = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={{ nodes: [note('a')], setNodes } as never} boardState={boardState as never}
    session={{ canEdit: false }} runtime={{ cardsEditable: false, nodesRef: { current: [] } } as never}>{children}</CanvasTestValues>;
  renderHook(useCanvasEditing, { wrapper }).result.current.nameSystem('a', 'Launch');
  expect(setNodes).not.toHaveBeenCalled();
});
