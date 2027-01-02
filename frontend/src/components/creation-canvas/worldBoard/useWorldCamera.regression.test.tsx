// @vitest-environment jsdom
/** regression: the view a person left is kept until it is known where the board stands, and the camera goes along with an area laid elsewhere. */
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { GROUND_PER_PX, boardOriginIn, groundRectOfArea, groundToBoard, type WorldCamera, type WorldEditing } from '@builderforce/knowledge-graph-view';
import type { SessionAreaRect } from '@builderforce/creation-canvas-contract';
import type { BoardViewport } from '../boardCamera';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CreationFlowNode } from '../CreationNode';
import type { BoardPlace } from './boardPlace';
import { useWorldCamera } from './useWorldCamera';
import { useWorldEditing } from './useWorldEditing';

const h = vi.hoisted(() => ({ place: undefined as unknown }));
vi.mock('./boardPlace', async (importOriginal) => ({ ...(await importOriginal<typeof import('./boardPlace')>()), useBoardPlace: () => h.place }));

const LEFT = { x: -900, y: -700, zoom: 1.5 };
/** In the middle of that view. */
const NODES = [{ id: 'a', type: 'creation', position: { x: 900, y: 650 }, width: 200, height: 150, data: { kind: 'note', title: 'a' } }] as unknown as CreationFlowNode[];
const AREA: SessionAreaRect = { x: 66, y: 0, w: 31, h: 27 };
const standIn = (area: SessionAreaRect, known = true): BoardPlace => ({ origin: boardOriginIn(area, null), area, auto: true, known });

let world: WorldCamera;
let pending: { current: BoardViewport | null };
function open(use = () => useWorldCamera(NODES), more: { board?: object; boardState?: object; actions?: object } = {}) {
  const pane = document.createElement('div');
  Object.defineProperties(pane, { clientWidth: { value: 1200 }, clientHeight: { value: 800 } });
  const board = { nodes: NODES, worldCameraRef: { current: null }, flowWrapRef: { current: pane }, ...more.board };
  const boardState = { pendingViewportRef: pending, pendingFocusRef: { current: null }, cameraStored: true, phoneViewport: false, ...more.boardState };
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={board as never} boardState={boardState as never} {...(more.actions && { actions: more.actions as never })}>{children}</CanvasTestValues>;
  const { result, rerender } = renderHook(use, { wrapper });
  act(() => result.current(world));
  return (place: BoardPlace) => { h.place = place; rerender(); };
}

beforeEach(() => {
  let view = { x: 0, z: 0, width: 20 };
  world = { groundAt: () => null, focus: vi.fn(), view: () => view, look: vi.fn((next: typeof view) => { view = next; }), zoom: vi.fn(), fromAbove: vi.fn() };
  pending = { current: LEFT };
});

it('regression: on a cold load the saved view waits for the board\'s place, and is then shown there', () => {
  h.place = standIn(AREA, false);
  const stand = open();
  expect(pending.current).toBe(LEFT);
  expect(world.look).not.toHaveBeenCalled();
  expect(world.focus).not.toHaveBeenCalled();
  stand(standIn(AREA));
  expect(world.look).toHaveBeenCalledTimes(1);
  expect(pending.current).toBeNull();
});

it('regression: a session is entered as the World enters it, also where the view that was left shows nothing of it', () => {
  world.enter = vi.fn();
  pending.current = null;
  h.place = standIn(AREA);
  open();
  expect(vi.mocked(world.enter).mock.calls).toEqual([[groundRectOfArea(AREA)]]);
  expect(world.focus).not.toHaveBeenCalled();
  // Over the HQ: of this session nothing is in view there.
  vi.mocked(world.enter).mockClear();
  const at = groundToBoard({ x: 0, z: 0 }, boardOriginIn(AREA, null));
  pending.current = { x: 600 - at.x * 4, y: 400 - at.y * 4, zoom: 4 };
  open();
  expect(world.enter).toHaveBeenCalledWith(groundRectOfArea(AREA));
  expect(world.look).not.toHaveBeenCalled();
});

it('regression: a session come to in the World is entered, leaning over it, whatever view of it was kept before', () => {
  world.enter = vi.fn();
  Object.assign(world, { arriving: true });
  h.place = standIn(AREA);
  open();
  expect(vi.mocked(world.enter).mock.calls).toEqual([[groundRectOfArea(AREA)]]);
  expect(world.look).not.toHaveBeenCalled();
  expect(pending.current).toBeNull();
});

/** The stored form of a view over the whole World, as the World opens on it: 108 away, with its middle outside the session's area. */
function overview(): BoardViewport {
  const at = groundToBoard({ x: 30, z: 31 }, boardOriginIn(AREA, null)), width = 2 * 108 * Math.tan(Math.PI / 9) * (1200 / 800);
  const zoom = (1200 * GROUND_PER_PX) / width;
  return { x: 600 - at.x * zoom, y: 400 - at.y * zoom, zoom };
}

it('regression: an opening of the World that was kept as a session\'s view is dropped, and the session is entered', () => {
  world.enter = vi.fn();
  pending.current = overview();
  h.place = standIn(AREA);
  const forget = vi.fn();
  open(() => useWorldCamera(NODES, forget));
  expect(vi.mocked(world.enter).mock.calls).toEqual([[groundRectOfArea(AREA)]]);
  expect(world.look).not.toHaveBeenCalled();
  expect(forget).toHaveBeenCalledOnce();
  expect(pending.current).toBeNull();
});

it('regression: as wide a view that the person looked at themselves is gone back to, and so is a near one of any age', () => {
  world.enter = vi.fn();
  h.place = standIn(AREA);
  const forget = vi.fn();
  for (const left of [{ ...overview(), own: true as const }, LEFT]) {
    vi.mocked(world.look).mockClear();
    pending.current = left;
    open(() => useWorldCamera(NODES, forget));
    expect(world.look).toHaveBeenCalledOnce();
  }
  expect(world.enter).not.toHaveBeenCalled();
  expect(forget).not.toHaveBeenCalled();
});

it('regression: the board keeps no view in place of the dropped one, and the next one the person looks at as their own', () => {
  world.enter = vi.fn();
  pending.current = overview();
  h.place = standIn(AREA);
  const onViewportChange = vi.fn(), forgetViewport = vi.fn();
  let editing: WorldEditing | undefined;
  open(() => { editing = useWorldEditing(NODES); return editing!.onCamera!; }, {
    board: { selectedIds: [], setSelectedIds: vi.fn(), setSelectedId: vi.fn() },
    boardState: { surface: 'room', drawing: null, canvasGesture: 'pan', t: (key: string) => key },
    actions: { interaction: { onCanvasNodesChange: vi.fn(), onConnect: vi.fn(), onViewportChange, forgetViewport }, intake: {}, editing: {}, view: { framedBoard: { nodes: NODES, edges: [], memberIdsOf: () => [] } } },
  });
  expect(forgetViewport).toHaveBeenCalledOnce();
  // Nobody moved the camera, so nobody is told of a move.
  expect(onViewportChange).not.toHaveBeenCalled();
  act(() => editing!.onView!());
  expect(forgetViewport).toHaveBeenCalledOnce();
  expect(onViewportChange).toHaveBeenCalledOnce();
  expect(onViewportChange.mock.lastCall![0]).toMatchObject({ own: true });
});

it('regression: with no view left the session\'s ground is shown, again when it is laid elsewhere, and not when it only grew', () => {
  pending.current = null;
  h.place = standIn(AREA);
  const stand = open();
  expect(vi.mocked(world.focus).mock.calls).toEqual([[groundRectOfArea(AREA)]]);
  const grown = { ...AREA, w: 43 }, elsewhere = { ...grown, x: -40, y: 50 };
  stand(standIn(grown));
  expect(world.focus).toHaveBeenCalledTimes(1);
  stand(standIn(elsewhere));
  expect(world.focus).toHaveBeenLastCalledWith(groundRectOfArea(elsewhere));
  expect(world.focus).toHaveBeenCalledTimes(2);
});
