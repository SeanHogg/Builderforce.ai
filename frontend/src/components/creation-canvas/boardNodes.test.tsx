import { render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { BoardNodesProvider, useBoardNodes, type BoardNodes } from './boardNodes';
import { useAuthoredNodeSize, useBoardNeighbours, useCalendarBoardObjects, useFrameMemberCount } from './bodies/boardSubscriptions';

const object = (id: string, over: Partial<CanvasObject> = {}): CanvasObject =>
  ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id }, ...over });

/** Each card under the provider counts its own renders; the cards keep their identity, as the regions of the canvas do. */
function board(read: () => unknown) {
  const seen: unknown[] = [];
  function Card() { seen.push(read()); return null; }
  const card = <Card />;
  const show = (nodes: readonly CanvasObject[]) => <BoardNodesProvider nodes={nodes}>{card}</BoardNodesProvider>;
  return { seen, show };
}

const a = object('a', { width: 300, height: 200 });
const b = object('b');
const edited = { ...b, data: { ...b.data, title: 'Edited' } };

describe('the board a card reads', () => {
  it('regression: a change to another object does not re-render a card that reads only its own', () => {
    const { seen, show } = board(() => useAuthoredNodeSize('a'));
    const { rerender } = render(show([a, b]));
    rerender(show([a, edited]));
    rerender(show([a]));
    expect(seen).toEqual([{ width: 300, height: 200 }]);

    rerender(show([{ ...a, width: 420 }]));
    expect(seen).toEqual([{ width: 300, height: 200 }, { width: 420, height: 200 }]);
  });

  it('regression: a card whose kind reads no neighbours is not re-rendered by one', () => {
    const { seen, show } = board(() => [useBoardNeighbours(false), useCalendarBoardObjects(false), useFrameMemberCount('a', false)]);
    const { rerender } = render(show([a, b]));
    rerender(show([a, edited]));
    expect(seen).toEqual([[[], [], 0]]);
  });

  it('gives a card that reads its neighbours their edits, and not their moves', () => {
    const { seen, show } = board(() => useBoardNeighbours(true));
    const { rerender } = render(show([a, b]));
    rerender(show([a, { ...b, position: { x: 50, y: 50 } }]));
    expect(seen).toHaveLength(1);

    rerender(show([a, edited]));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual([a.data, edited.data]);
  });

  it('counts what a frame holds, and re-renders it only when the count changes', () => {
    const frame = object('frame', { width: 800, height: 600, data: { kind: 'frame', title: 'Launch' } });
    const inside = object('inside', { position: { x: 100, y: 100 }, width: 100, height: 100 });
    const { seen, show } = board(() => useFrameMemberCount('frame', true));
    const { rerender } = render(show([frame, inside]));
    rerender(show([frame, { ...inside, data: { ...inside.data, title: 'Edited' } }]));
    expect(seen).toEqual([1]);

    rerender(show([frame, { ...inside, position: { x: 5000, y: 5000 } }]));
    expect(seen).toEqual([1, 0]);
  });

  it('regression: a card outside a board reads an empty one', () => {
    const { result } = renderHook(() => ({
      size: useAuthoredNodeSize('a'), neighbours: useBoardNeighbours(true), objects: useCalendarBoardObjects(true), held: useFrameMemberCount('a', true),
    }));
    expect(result.current).toEqual({ size: {}, neighbours: [], objects: [], held: 0 });
  });

  it('reads the board again when what is selected changes', () => {
    const titleOfA = (nodes: BoardNodes) => nodes.get('a')?.data.title;
    const titleOfB = (nodes: BoardNodes) => nodes.get('b')?.data.title;
    const Title = ({ select }: { select: typeof titleOfA }) => <p>{useBoardNodes(select)}</p>;
    const { rerender } = render(<BoardNodesProvider nodes={[a, b]}><Title select={titleOfA} /></BoardNodesProvider>);
    expect(screen.getByText('a')).toBeInTheDocument();
    rerender(<BoardNodesProvider nodes={[a, b]}><Title select={titleOfB} /></BoardNodesProvider>);
    expect(screen.getByText('b')).toBeInTheDocument();
  });
});
