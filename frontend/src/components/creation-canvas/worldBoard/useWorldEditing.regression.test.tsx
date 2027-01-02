// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { boardToGround, GROUND_PER_PX } from '@builderforce/knowledge-graph-view';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CreationFlowNode } from '../CreationNode';
import { useWorldEditing } from './useWorldEditing';
import { useWorldGround } from './useWorldGround';

/*
 * The World and the board are two views of ONE board: what is done on the ground goes through the board's own selection, change
 * path and connection rule, so undo, offline storage and collaboration see nothing new.
 */
const node = (id: string, data: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  ({ id, type: 'creation', position: { x: 0, y: 0 }, width: 300, height: 200, data: { kind: 'note', title: id, ...data }, ...extra }) as unknown as CreationFlowNode;
const NODES = [node('a', {}, { selected: true }), node('b'), node('locked', { placementLocked: true }), node('branch', { kind: 'flowStep', stepKind: 'branch' }), node('away', { placementHidden: true }, { hidden: true })];
const DRAWING = node('ink', { kind: 'drawing', drawingWidth: 300, drawingHeight: 200, strokes: [{ id: 's', tool: 'pen', points: [{ x: 0, y: 0 }, { x: 300, y: 200 }], stroke: '#ff0000', strokeWidth: 10 }] });

const setSelectedIds = vi.fn();
const setSelectedId = vi.fn();
const onCanvasNodesChange = vi.fn();
const onConnect = vi.fn();
const deleteObjects = vi.fn();
const expandFrame = vi.fn();
const nameSystem = vi.fn();
afterEach(() => vi.clearAllMocks());

function open({ canEdit = true, actions = true, nodes = NODES } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues
    board={{ nodes, selectedIds: ['a'], setSelectedIds, setSelectedId, worldCameraRef: { current: null } } as never}
    boardState={{ surface: 'room', drawing: null, canvasGesture: 'pan', t: (key: string) => key } as never}
    session={{ canEdit }}
    actions={(actions ? {
      interaction: { onCanvasNodesChange, onConnect }, intake: {},
      editing: { copyObjects: vi.fn(), toggleObjectsLock: vi.fn(), toggleObjectsHidden: vi.fn(), duplicateObjects: vi.fn(), deleteObjects, expandFrame, nameSystem },
      view: { framedBoard: { nodes, edges: [], memberIdsOf: () => [] } },
    } : {}) as never}
  >{children}</CanvasTestValues>;
  return renderHook(() => { const ground = useWorldGround(); return { ...ground, editing: useWorldEditing(ground.nodes) }; }, { wrapper }).result;
}

it('regression: an object that is hidden is not listed in the World', () => {
  const result = open();
  const places = NODES.map(({ id }) => ({ id: `object:${id}`, landmark: 'card' as const }));
  expect(result.current.nodes.map(({ id }) => id)).not.toContain('away');
  const shown = result.current.standOnGround([...places, { id: 'dock:files', landmark: 'files' as never }]);
  expect(shown.map(({ id }) => id)).toEqual(['object:a', 'object:b', 'object:locked', 'object:branch', 'dock:files']);
  expect(shown[0]!.object).toMatchObject(boardToGround({ x: 150, y: 100 }));
  expect(shown.at(-1)!.object).toBeUndefined();
});

it('regression: picking on the ground is the board\'s one selection, its own flags included', () => {
  const result = open();
  expect(result.current.editing!.selected).toEqual(['object:a']);
  act(() => result.current.editing!.select(['object:b'], 'add'));
  expect(setSelectedIds).toHaveBeenLastCalledWith(['a', 'b']);
  expect(setSelectedId).toHaveBeenLastCalledWith(null);
  expect(onCanvasNodesChange).toHaveBeenLastCalledWith([{ type: 'select', id: 'b', selected: true }]);
  act(() => result.current.editing!.select(['object:a'], 'toggle'));
  expect(setSelectedIds).toHaveBeenLastCalledWith([]);
});

it('regression: a drag and a resize are stored as the board stores them, and a locked object stays', () => {
  const { editing } = open().current;
  const centre = boardToGround({ x: 650, y: 500 });
  editing!.move([{ id: 'object:b', ...centre }, { id: 'object:locked', ...centre }]);
  expect(onCanvasNodesChange).toHaveBeenLastCalledWith([{ type: 'position', id: 'b', position: { x: 500, y: 400 }, dragging: false }]);
  editing!.resize('object:b', { width: 500 * GROUND_PER_PX, depth: 10 * GROUND_PER_PX });
  expect(onCanvasNodesChange).toHaveBeenLastCalledWith([expect.objectContaining({ type: 'dimensions', id: 'b', dimensions: { width: 500, height: 130 } })]);
  onCanvasNodesChange.mockClear();
  editing!.resize('object:locked', { width: 9, depth: 9 });
  expect(onCanvasNodesChange).not.toHaveBeenCalled();
});

it('regression: a size taken from the far left corner moves that corner in the same change, and a put-away frame is opened', () => {
  const { editing } = open().current;
  // 300 by 200 at (0, 0), made 400 by 260 with the near right corner still at (300, 200).
  editing!.resize('object:b', { width: 400 * GROUND_PER_PX, depth: 260 * GROUND_PER_PX, ...boardToGround({ x: 100, y: 70 }) });
  expect(onCanvasNodesChange).toHaveBeenCalledTimes(1);
  const [position, size] = onCanvasNodesChange.mock.calls[0]![0];
  expect(position).toMatchObject({ type: 'position', id: 'b' });
  expect(position.position.x).toBeCloseTo(-100);
  expect(position.position.y).toBeCloseTo(-60);
  expect(size).toMatchObject({ type: 'dimensions', id: 'b', dimensions: { width: 400, height: 260 } });
  editing!.expand!('object:b');
  expect(expandFrame).toHaveBeenCalledWith('b');
  expect(open({ canEdit: false }).current.editing!.expand).toBeUndefined();
});

it('regression: a drawing given a size and a place takes both in the same change', () => {
  const { editing } = open({ nodes: [DRAWING] }).current;
  editing!.resize('object:ink', { width: 600 * GROUND_PER_PX, depth: 400 * GROUND_PER_PX, ...boardToGround({ x: 500, y: 400 }) });
  expect(onCanvasNodesChange).toHaveBeenCalledTimes(1);
  const changes = onCanvasNodesChange.mock.calls[0]![0];
  expect(changes).toMatchObject([{ type: 'replace', id: 'ink', item: { style: { width: 600, height: 400 } } }]);
  expect(changes[0].item.position.x).toBeCloseTo(200);
  expect(changes[0].item.position.y).toBeCloseTo(200);
  // Without a place its corner stays.
  editing!.resize('object:ink', { width: 600 * GROUND_PER_PX, depth: 400 * GROUND_PER_PX });
  expect(onCanvasNodesChange.mock.calls[1]![0]).toMatchObject([{ type: 'replace', item: { position: { x: 0, y: 0 } } }]);
});

it('regression: whether a System was given its name is answered as the board says it', () => {
  nameSystem.mockReturnValueOnce(false).mockReturnValueOnce(true);
  const { nameSystem: give } = open().current.editing!;
  expect([give!('object:b', 'Launch'), give!('object:b', 'Launch'), give!('object:gone', 'Launch')]).toEqual([false, true, false]);
});

it('regression: the name of a System goes to the object that carries it, and who may not edit gives none', () => {
  open().current.editing!.nameSystem!('object:b', 'Launch');
  expect(nameSystem).toHaveBeenCalledExactlyOnceWith('b', 'Launch');
  expect(open({ canEdit: false }).current.editing!.nameSystem).toBeUndefined();
});

it('regression: a connection keeps the way out it left by, and never joins an object to itself', () => {
  const { editing } = open().current;
  editing!.connect('object:branch', 'object:b', 'outlet:false');
  expect(onConnect).toHaveBeenCalledWith({ source: 'branch', target: 'b', sourceHandle: 'outlet:false', targetHandle: null });
  expect(editing!.canConnect('object:b', 'object:b')).toBe(false);
  editing!.connect('object:b', 'object:b');
  expect(onConnect).toHaveBeenCalledTimes(1);
});

it('offers Delete on an unlocked object only, and only copying to a reader who cannot edit', () => {
  const { editing } = open().current;
  expect(Object.keys(editing!.actions('object:locked')).sort()).toEqual(['copy', 'duplicate', 'hide', 'lock']);
  editing!.actions('object:b').delete!();
  expect(deleteObjects).toHaveBeenCalledWith(['b']);
  expect(Object.keys(open({ canEdit: false }).current.editing!.actions('object:b'))).toEqual(['copy']);
});

it('is absent where the board publishes no actions: the World then only opens its places', () => {
  expect(open({ actions: false }).current.editing).toBeUndefined();
});
