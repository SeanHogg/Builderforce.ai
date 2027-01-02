// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Edge } from '@/domains/canvas/domain/boardGraph';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

import { trackActivity } from '@/lib/activity/tracker';
import { DEFAULT_CONNECTION_STYLE } from '@/lib/canvasConnectionStyle';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasInteraction } from './useCanvasInteraction';

/*
 * regression: a workflow run follows the arm whose LABEL is the step's answer. A connection made on the World's ground reaches the
 * same writer as one drawn on the board, so the label it stores must be the way out's name.
 */
const nodes = [
  { id: 'branch', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'flowStep', title: 'Decide', stepKind: 'branch' } },
  { id: 'note', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Brief' } },
];

afterEach(() => { vi.clearAllMocks(); });

/** The interaction of a board with these objects selected, and what its next connection write makes of some connections. */
function interaction(selectedIds: string[] = [], edges: Edge[] = [], runtime: { heldByOthers?: ReadonlySet<string> } = {}) {
  const setEdges = vi.fn(), setConnectionStyleState = vi.fn(), setNotice = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues
    board={{ nodes, edges, setEdges, selectedIds, setNotice } as never}
    boardState={{ t: (key: string, values?: object) => `${key} ${JSON.stringify(values)}`, connectionKind: 'reference', connectionStyle: DEFAULT_CONNECTION_STYLE, setConnectionStyleState, canvasGesture: 'pan', drawing: null, drawingMode: false } as never}
    sessionState={{}} runtime={runtime as never}
  >{children}</CanvasTestValues>;
  const { result } = renderHook(useCanvasInteraction, { wrapper });
  return { act: result.current, setEdges, setNotice, setConnectionStyleState, written: (edges: Edge[]) => (setEdges.mock.calls[0]![0] as (edges: Edge[]) => Edge[])(edges) };
}

it.each([
  ['branch', 'note', 'outlet:false', 'false'],
  ['note', 'branch', null, 'reference'],
])('regression: %s to %s by %s is stored as "%s"', (source, target, sourceHandle, label) => {
  const { act, written } = interaction();
  act.onConnect({ source, target, sourceHandle, targetHandle: null });
  const [stored] = written([]);
  // An end with no named way out is stored without a handle.
  expect(stored).toMatchObject({ source, target, ...(sourceHandle ? { sourceHandle } : {}), label });
  if (!sourceHandle) expect(stored).not.toHaveProperty('sourceHandle');
  expect(stored).not.toHaveProperty('targetHandle');
});

const EDGES: Edge[] = [{ id: 'e1', source: 'branch', target: 'note', data: { connectionKind: 'blocks' } }, { id: 'e2', source: 'note', target: 'other' }];

it('regression: two objects already connected say so, and nothing is recorded; by another way out they still connect', () => {
  const { act, setEdges, setNotice } = interaction([], EDGES);
  act.onConnect({ source: 'branch', target: 'note', sourceHandle: null, targetHandle: null });
  expect(setNotice).toHaveBeenCalledExactlyOnceWith('worldBar.connected {"from":"Decide","to":"Brief"}');
  expect(setEdges).not.toHaveBeenCalled();
  expect(trackActivity).not.toHaveBeenCalled();
  act.onConnect({ source: 'branch', target: 'note', sourceHandle: 'outlet:false', targetHandle: null });
  expect(setEdges).toHaveBeenCalledTimes(1);
});

it.each([['branch', 'note'], ['note', 'branch']])('regression: from %s to %s, with an end another person holds, nothing is connected and it says why', (source, target) => {
  const { act, setEdges, setNotice } = interaction([], [], { heldByOthers: new Set(['note']) });
  act.onConnect({ source, target, sourceHandle: null, targetHandle: null });
  expect(setNotice).toHaveBeenCalledExactlyOnceWith('noticeObjectLocked undefined');
  expect(setEdges).not.toHaveBeenCalled();
  expect(trackActivity).not.toHaveBeenCalled();
});

it('regression: a style restyles the connections between the selected objects, and keeps what they mean', () => {
  const { act, written, setConnectionStyleState } = interaction(['branch', 'note']);
  act.setConnectionStyle({ line: 'dashed' });
  const [between, other] = written(EDGES);
  expect(between!.data).toEqual({ connectionKind: 'blocks', connectionStyle: { ...DEFAULT_CONNECTION_STYLE, line: 'dashed' } });
  expect(between!.style).toMatchObject({ strokeDasharray: '8 5' });
  expect(other).toBe(EDGES[1]);
  expect(setConnectionStyleState).toHaveBeenCalledWith({ ...DEFAULT_CONNECTION_STYLE, line: 'dashed' });
});

it('regression: with nothing selected a style only arms the next connection', () => {
  const { act, written } = interaction();
  act.setConnectionStyle({ ends: 'both' });
  expect(written(EDGES)).toBe(EDGES);
});

it('regression: one connection can be taken away', () => {
  const { act, written } = interaction();
  act.removeConnection('e1');
  expect(written(EDGES).map((edge) => edge.id)).toEqual(['e2']);
});
