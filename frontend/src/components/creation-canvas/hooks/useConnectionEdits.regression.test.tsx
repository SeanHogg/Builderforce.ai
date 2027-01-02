// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { DEFAULT_CONNECTION_STYLE } from '@/lib/canvasConnectionStyle';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useConnectionEdits } from './useConnectionEdits';

/* regression: a connection made on the ground could not be named or turned round, and one to an object somebody else holds was changed here. */
const node = (id: string, data: object = { kind: 'note' }) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { title: id, ...data } });
const NODES = [node('a'), node('b'), node('held'), node('branch', { kind: 'flowStep', stepKind: 'branch' })];
const EDGES: Edge[] = [
  { id: 'ab', source: 'a', target: 'b', label: 'reference', targetHandle: 'left', data: { connectionKind: 'blocks' } },
  { id: 'ah', source: 'a', target: 'held', label: 'reference' },
  { id: 'out', source: 'branch', target: 'a', sourceHandle: 'outlet:true', label: 'true' },
  { id: 'in', source: 'b', target: 'branch', label: 'reference' },
];

function edits(edges: Edge[] = EDGES, selectedIds: string[] = []) {
  const setEdges = vi.fn(), setNotice = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues
    board={{ nodes: NODES, edges, setEdges, selectedIds, setNotice } as never}
    boardState={{ t: (key: string) => key, connectionStyle: DEFAULT_CONNECTION_STYLE, setConnectionStyleState: vi.fn() } as never}
    runtime={{ heldByOthers: new Set(['held']) } as never}
  >{children}</CanvasTestValues>;
  const { result } = renderHook(useConnectionEdits, { wrapper });
  /** The board's connections after the last write. */
  const after = () => (setEdges.mock.lastCall![0] as (edges: Edge[]) => Edge[])(edges);
  return { act: result.current, setEdges, setNotice, after };
}

it('regression: a connection is renamed, and without a name it is called what it means', () => {
  const { act, after } = edits();
  act.renameConnection('ab', '  feeds ');
  expect(after()[0]).toMatchObject({ id: 'ab', label: 'feeds' });
  act.renameConnection('ab', '   ');
  expect(after()[0]).toMatchObject({ id: 'ab', label: 'blocks' });
});

it('regression: turned round, it goes the other way and keeps what it is', () => {
  const { act, after } = edits();
  act.reverseConnection('ab');
  const [turned, ...rest] = after();
  expect(turned).toEqual({ id: 'ab', source: 'b', target: 'a', sourceHandle: 'left', label: 'reference', data: { connectionKind: 'blocks' } });
  expect(rest).toEqual(EDGES.slice(1));
});

it('regression: where one goes that way already it is not turned round, and it says so', () => {
  const { act, setEdges, setNotice } = edits([{ id: 'ab', source: 'a', target: 'b' }, { id: 'ba', source: 'b', target: 'a' }]);
  act.reverseConnection('ab');
  expect(setEdges).not.toHaveBeenCalled();
  expect(setNotice).toHaveBeenCalledExactlyOnceWith('worldBar.connected');
});

it('regression: a way out of a step that decides keeps its name and its direction, and nothing is turned round into one', () => {
  const { act, setEdges } = edits();
  act.renameConnection('out', 'maybe');
  act.reverseConnection('out');
  act.reverseConnection('in');
  expect(setEdges).not.toHaveBeenCalled();
});

it.each<[string, (act: ReturnType<typeof useConnectionEdits>) => void]>([
  ['removed', (act) => act.removeConnection('ah')],
  ['renamed', (act) => act.renameConnection('ah', 'feeds')],
  ['turned round', (act) => act.reverseConnection('ah')],
])('regression: with an end another person holds it is not %s, and it says why', (_what, run) => {
  const { act, setEdges, setNotice } = edits();
  run(act);
  expect(setEdges).not.toHaveBeenCalled();
  expect(setNotice).toHaveBeenCalledExactlyOnceWith('noticeObjectLocked');
});

it('regression: renaming and taking away answer whether they were done', () => {
  const { act } = edits();
  expect([act.renameConnection('ab', 'feeds'), act.renameConnection('ab', 'reference'), act.removeConnection('ab')]).toEqual([true, true, true]);
  expect([act.renameConnection('ah', 'feeds'), act.removeConnection('ah')]).toEqual([false, false]);
});

it('regression: a style leaves the connection to an object another person holds as it is', () => {
  const { act, after, setNotice } = edits(EDGES, ['a', 'b', 'held']);
  act.setConnectionStyle({ line: 'dashed' });
  expect(after()[0]!.data).toMatchObject({ connectionStyle: { line: 'dashed' } });
  expect(after()[1]).toBe(EDGES[1]);
  expect(setNotice).toHaveBeenCalledExactlyOnceWith('noticeObjectLocked');
});
