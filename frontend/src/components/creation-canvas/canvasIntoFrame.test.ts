import { describe, expect, it } from 'vitest';
import { carriedNodeIds } from './canvasCarriedNodes';
import { moveNodesIntoFrame } from './canvasIntoFrame';
import { canvasNodeDimensions } from './creationCanvasLayout';
import type { CreationFlowNode } from './CreationNode';

const node = (id: string, kind: string, x: number, y: number, width = 200, height = 120, data: Record<string, unknown> = {}) =>
  ({ id, type: 'creation', position: { x, y }, width, height, data: { kind, title: id, ...data } }) as unknown as CreationFlowNode;
const inside = (one: CreationFlowNode, frame: CreationFlowNode) => {
  const a = canvasNodeDimensions(one), f = canvasNodeDimensions(frame);
  return one.position.x >= frame.position.x && one.position.y >= frame.position.y
    && one.position.x + a.width <= frame.position.x + f.width && one.position.y + a.height <= frame.position.y + f.height;
};
const of = (nodes: CreationFlowNode[], id: string) => nodes.find((one) => one.id === id)!;

describe('moving objects into a frame', () => {
  const board = [node('frame', 'frame', 1000, 1000, 500, 300), node('a', 'note', 0, 0), node('b', 'note', 300, 0), node('ink', 'drawing', 20, 10, 50, 50, { annotatesId: 'a' })];

  it('puts each at a free spot inside it, with the marks drawn on it', () => {
    const { nodes, moved } = moveNodesIntoFrame(board, ['a', 'b'], 'frame', () => []);
    expect(moved).toEqual(['a', 'b']);
    const frame = of(nodes, 'frame');
    expect(inside(of(nodes, 'a'), frame)).toBe(true);
    expect(inside(of(nodes, 'b'), frame)).toBe(true);
    expect(of(nodes, 'ink').position).toEqual({ x: of(nodes, 'a').position.x + 20, y: of(nodes, 'a').position.y + 10 });
  });

  it('grows the frame for what does not fit', () => {
    const big = [board[0]!, node('big', 'note', 0, 0, 900, 700)];
    const { nodes } = moveNodesIntoFrame(big, ['big'], 'frame', () => []);
    expect(inside(of(nodes, 'big'), of(nodes, 'frame'))).toBe(true);
  });

  it('leaves the board as it was for a locked object, one already inside, and a frame put into itself or its own content', () => {
    const locked = [board[0]!, node('a', 'note', 0, 0, 200, 120, { placementLocked: true })];
    expect(moveNodesIntoFrame(locked, ['a'], 'frame', () => []).nodes).toBe(locked);
    expect(moveNodesIntoFrame(board, ['a'], 'frame', () => ['a']).nodes).toBe(board);
    expect(moveNodesIntoFrame(board, ['frame'], 'frame', () => []).nodes).toBe(board);
    const nested = [node('outer', 'frame', 0, 0, 900, 900), node('inner', 'frame', 50, 50, 300, 300)];
    expect(moveNodesIntoFrame(nested, ['outer'], 'inner', (id) => (id === 'outer' ? ['inner'] : [])).nodes).toBe(nested);
  });
});

it('a frame carries what it holds, and an object the marks drawn on it', () => {
  const nodes = [node('frame', 'frame', 0, 0), node('a', 'note', 10, 10), node('ink', 'drawing', 0, 0, 5, 5, { annotatesId: 'a' })];
  expect(carriedNodeIds(nodes, 'frame', () => ['a'])).toEqual(['a']);
  expect(carriedNodeIds(nodes, 'a', () => [])).toEqual(['ink']);
  expect(carriedNodeIds(nodes, 'gone', () => [])).toEqual([]);
});
