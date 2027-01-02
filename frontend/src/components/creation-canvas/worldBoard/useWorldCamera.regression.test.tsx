// @vitest-environment jsdom
/** regression: the view a person left is kept until it is known where the board stands, and the camera goes along with an area laid elsewhere. */
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { boardOriginIn, groundRectOfArea, groundToBoard, type WorldCamera } from '@builderforce/knowledge-graph-view';
import type { SessionAreaRect } from '@builderforce/creation-canvas-contract';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import type { CreationFlowNode } from '../CreationNode';
import type { BoardPlace } from './boardPlace';
import { useWorldCamera } from './useWorldCamera';

const h = vi.hoisted(() => ({ place: undefined as unknown }));
vi.mock('./boardPlace', async (importOriginal) => ({ ...(await importOriginal<typeof import('./boardPlace')>()), useBoardPlace: () => h.place }));

const LEFT = { x: -900, y: -700, zoom: 1.5 };
/** In the middle of that view. */
const NODES = [{ id: 'a', type: 'creation', position: { x: 900, y: 650 }, width: 200, height: 150, data: { kind: 'note', title: 'a' } }] as unknown as CreationFlowNode[];
const AREA: SessionAreaRect = { x: 66, y: 0, w: 31, h: 27 };
const standIn = (area: SessionAreaRect, known = true): BoardPlace => ({ origin: boardOriginIn(area, null), area, auto: true, known });

let world: WorldCamera;
let pending: { current: typeof LEFT | null };
function open() {
  const pane = document.createElement('div');
  Object.defineProperties(pane, { clientWidth: { value: 1200 }, clientHeight: { value: 800 } });
  const board = { nodes: NODES, worldCameraRef: { current: null }, flowWrapRef: { current: pane } };
  const boardState = { pendingViewportRef: pending, pendingFocusRef: { current: null }, cameraStored: true, phoneViewport: false };
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={board as never} boardState={boardState as never}>{children}</CanvasTestValues>;
  const { result, rerender } = renderHook(() => useWorldCamera(NODES), { wrapper });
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
