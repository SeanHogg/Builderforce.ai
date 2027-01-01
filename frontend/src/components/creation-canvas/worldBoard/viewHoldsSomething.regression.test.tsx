// @vitest-environment jsdom
import { useEffect } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldCamera } from '@builderforce/knowledge-graph-view';
import type { CreationFlowNode } from '../CreationNode';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useWorldCamera } from './useWorldCamera';
import { viewHoldsSomething } from './worldBoardCamera';

afterEach(cleanup);

const node = (id: string, x: number, y: number) => ({ id, type: 'creation', position: { x, y }, width: 260, height: 180, data: { kind: 'sticky', title: id } }) as unknown as CreationFlowNode;
/** The board of the live report, the camera a 360 px phone left on it, and the two stages. */
const BOARD = [node('brain', 120, 140), node('frame', -3585.25, 1384.93), node('note', -4561.42, 2576.67)];
const LEFT_ON_PHONE = { x: 300.78, y: 257.93, zoom: 0.058 };
const PHONE = { width: 360, height: 624 };
const DESKTOP = { width: 1040, height: 727 };

/** Opens the board on a desktop with this stored camera; what the World was told. */
function openWith(left: { x: number; y: number; zoom: number }) {
  const world = { groundAt: () => null, focus: vi.fn(), view: () => ({ x: 0, z: 0, width: 20 }), look: vi.fn(), zoom: vi.fn(), fromAbove: vi.fn() } satisfies WorldCamera;
  const pane = document.createElement('div');
  Object.defineProperties(pane, { clientWidth: { value: DESKTOP.width }, clientHeight: { value: DESKTOP.height } });
  function Opener() {
    const onCamera = useWorldCamera(BOARD);
    useEffect(() => onCamera(world), [onCamera]);
    return null;
  }
  render(<CanvasTestValues
    board={{ worldCameraRef: { current: null }, flowWrapRef: { current: pane } } as never}
    boardState={{ pendingViewportRef: { current: left }, pendingFocusRef: { current: null }, cameraStored: true, phoneViewport: false } as never}
  ><Opener /></CanvasTestValues>);
  return world;
}

describe('regression: a board left on a phone opened on a desktop as an empty grey stage', () => {
  it('regression: the same stored camera holds the objects on the phone and nothing on the desktop', () => {
    expect(viewHoldsSomething(LEFT_ON_PHONE, PHONE, BOARD)).toBe(true);
    expect(viewHoldsSomething(LEFT_ON_PHONE, DESKTOP, BOARD)).toBe(false);
  });

  it('regression: with the timeline under it, the World still shows none of them', () => {
    expect(viewHoldsSomething(LEFT_ON_PHONE, DESKTOP, BOARD, { width: 1012, height: 512 })).toBe(false);
  });

  it('regression: an object off to one side, or beside an open panel, is still in view', () => {
    const one = [node('a', 120, 140)];
    for (const [x, y] of [[800, 200], [-100, 200], [300, -100], [300, 600]] as const) expect(viewHoldsSomething({ x, y, zoom: 1 }, DESKTOP, one), `${x},${y}`).toBe(true);
    for (const [x, y] of [[1100, 200], [300, 1000]] as const) expect(viewHoldsSomething({ x, y, zoom: 1 }, DESKTOP, one), `${x},${y}`).toBe(false);
  });

  it('an object under the middle counts, however large, and so does the HQ', () => {
    expect(viewHoldsSomething({ x: 400, y: 300, zoom: 1 }, DESKTOP, [node('a', 0, 0)])).toBe(true);
    expect(viewHoldsSomething({ x: -5000, y: -5000, zoom: 8 }, DESKTOP, [{ ...node('big', 0, 0), width: 4000, height: 4000 } as CreationFlowNode])).toBe(true);
    // The HQ stands 50 units west and 12 south of the board's corner.
    expect(viewHoldsSomething({ x: 520 + 50 / 0.012, y: 363 - 12 / 0.012, zoom: 1 }, DESKTOP, [])).toBe(true);
  });

  it('regression: the objects are framed when the stored camera has nothing in view, in one flight', () => {
    const world = openWith(LEFT_ON_PHONE);
    expect(world.focus).toHaveBeenCalledTimes(1);
    expect(world.look).not.toHaveBeenCalled();
  });

  it('a stored camera that has an object in view is left as it was', () => {
    const world = openWith({ x: 300, y: 200, zoom: 1 });
    expect(world.look).toHaveBeenCalledTimes(1);
    expect(world.focus).not.toHaveBeenCalled();
  });
});
