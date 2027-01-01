// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { cardResizeChange } from '../worldBoard/worldObjects';
import { useCanvasInteraction } from './useCanvasInteraction';

const nodes = [
  { id: 'frame', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'frame', title: 'Launch' } },
  { id: 'note', type: 'creation', position: { x: 50, y: 50 }, data: { kind: 'note', title: 'Brief' } },
];

/** The frame holds the note: what one change of the board writes. */
function written(changes: unknown[]) {
  const onNodesChange = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues
    board={{ nodes, onNodesChange } as never}
    boardState={{ canvasGesture: 'pan', drawing: null, drawingMode: false } as never}
    sessionState={{}} runtime={{ framedBoardRef: { current: { memberIdsOf: () => ['note'] } } } as never}
  >{children}</CanvasTestValues>;
  renderHook(useCanvasInteraction, { wrapper }).result.current.onCanvasNodesChange(changes as never);
  return (onNodesChange.mock.calls[0]![0] as { id: string }[]).map(({ id }) => id);
}
const position = { type: 'position', id: 'frame', position: { x: -100, y: 0 } };

it('regression: a frame moved takes what it holds along, and one made larger from its left side does not', () => {
  expect(written([position])).toEqual(['frame', 'note']);
  expect(written([position, cardResizeChange(nodes[0] as never, { width: 500, height: 300 })])).toEqual(['frame', 'frame']);
});

it('regression: a frame that is only measured while it moves, or moves while another object is resized, still takes what it holds along', () => {
  expect(written([position, { type: 'dimensions', id: 'frame', dimensions: { width: 500, height: 300 } }])).toEqual(['frame', 'frame', 'note']);
  expect(written([position, { type: 'dimensions', id: 'other', dimensions: { width: 500, height: 300 }, resizing: false }])).toEqual(['frame', 'other', 'note']);
});
