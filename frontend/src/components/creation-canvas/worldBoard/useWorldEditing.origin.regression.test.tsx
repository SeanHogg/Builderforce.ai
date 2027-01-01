// @vitest-environment jsdom
/** regression: an object is saved where it was put, also when the ground under its board moves between two edits. */
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { boardRectToGround, GROUND_PER_PX, type BoardOrigin } from '@builderforce/knowledge-graph-view';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CreationFlowNode } from '../CreationNode';
import type { BoardPlace } from './boardPlace';
import { useWorldEditing } from './useWorldEditing';

const h = vi.hoisted(() => ({ place: undefined as unknown }));
vi.mock('./boardPlace', async (importOriginal) => ({ ...(await importOriginal<typeof import('./boardPlace')>()), useBoardPlace: () => h.place }));

const WEST: BoardOrigin = { x: 60, z: 10 }, EAST: BoardOrigin = { x: 90, z: -20 };
const standAt = (origin: BoardOrigin): BoardPlace => ({ origin, area: null, auto: true, known: true });
const SIZE = { width: 300, height: 200 };
const NODES = [{ id: 'a', type: 'creation', position: { x: 0, y: 0 }, ...SIZE, data: { kind: 'note', title: 'a' } }] as unknown as CreationFlowNode[];
const onCanvasNodesChange = vi.fn();

/** What the World was last handed, as it keeps it until it has drawn the next one. */
function open() {
  const board = { nodes: NODES, selectedIds: ['a'], worldCameraRef: { current: null } }, boardState = { drawing: null, canvasGesture: 'pan', t: (key: string) => key };
  const actions = {
    interaction: { onCanvasNodesChange, onConnect: vi.fn() }, intake: {},
    editing: { copyObjects: vi.fn(), toggleObjectsLock: vi.fn(), toggleObjectsHidden: vi.fn(), duplicateObjects: vi.fn(), deleteObjects: vi.fn(), expandFrame: vi.fn() },
    view: { framedBoard: { nodes: NODES, edges: [], memberIdsOf: () => [] } },
  };
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={board as never} boardState={boardState as never} session={{ canEdit: true }} actions={actions as never}>{children}</CanvasTestValues>;
  return renderHook(() => useWorldEditing(NODES), { wrapper });
}
/** Where the object stands on the ground when its corner is at this place on the board. */
const ground = (x: number, origin: BoardOrigin) => boardRectToGround({ x, y: 0, ...SIZE }, origin);

beforeEach(() => { h.place = standAt(WEST); onCanvasNodesChange.mockClear(); });

it('regression: between two nudges the ground moved: each is saved as the step it was on the board', () => {
  const { result, rerender } = open();
  const before = result.current!;
  h.place = standAt(EAST);
  rerender();
  const savedAt = () => onCanvasNodesChange.mock.lastCall![0][0].position;
  // The World has not drawn the new ground yet: what it says is of the old one.
  const { x, z } = ground(25, WEST);
  before.move([{ id: 'object:a', x, z }]);
  expect(savedAt()).toEqual({ x: 25, y: 0 });
  // Now it has.
  const next = ground(50, EAST);
  result.current!.move([{ id: 'object:a', x: next.x, z: next.z }]);
  expect(savedAt()).toEqual({ x: 50, y: 0 });
});

it('regression: a far left corner taken from the old ground is saved where it was on the board', () => {
  const { result, rerender } = open();
  const before = result.current!;
  h.place = standAt(EAST);
  rerender();
  const { x, z, width, depth } = boardRectToGround({ x: -100, y: -60, width: 400, height: 260 }, WEST);
  before.resize('object:a', { width, depth, x, z });
  const [position, size] = onCanvasNodesChange.mock.calls[0]![0];
  expect(position.position.x).toBeCloseTo(-100);
  expect(position.position.y).toBeCloseTo(-60);
  expect(size).toMatchObject({ dimensions: { width: Math.round(width / GROUND_PER_PX), height: 260 } });
});
