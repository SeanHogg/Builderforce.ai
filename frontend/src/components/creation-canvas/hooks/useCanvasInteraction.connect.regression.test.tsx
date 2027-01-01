// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Edge } from '@xyflow/react';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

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

it.each([
  ['branch', 'note', 'outlet:false', 'false'],
  ['note', 'branch', null, 'reference'],
])('regression: %s to %s by %s is stored as "%s"', (source, target, sourceHandle, label) => {
  const setEdges = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues
    board={{ nodes, setEdges } as never}
    boardState={{ connectionKind: 'reference', connectionStyle: DEFAULT_CONNECTION_STYLE, canvasGesture: 'pan', drawing: null, drawingMode: false } as never}
    sessionState={{}} runtime={{}}
  >{children}</CanvasTestValues>;
  const { result } = renderHook(useCanvasInteraction, { wrapper });
  result.current.onConnect({ source, target, sourceHandle, targetHandle: null });
  const [edge] = (setEdges.mock.calls[0]![0] as (edges: Edge[]) => Edge[])([]);
  expect(edge).toMatchObject({ source, target, sourceHandle, targetHandle: null, label });
});
