import { describe, expect, it, vi } from 'vitest';
import { boardToGround, GROUND_PER_PX, type WorldCamera } from '@builderforce/knowledge-graph-view';
import type { CreationFlowNode } from '../CreationNode';
import { worldBoardCamera } from './worldBoardCamera';

const node = (id: string, x: number, y: number) => ({ id, type: 'creation', position: { x, y }, width: 300, height: 200, data: { kind: 'note', title: id } }) as unknown as CreationFlowNode;
const STAGE = { width: 1000, height: 600 };

function world(view = { ...boardToGround({ x: 400, y: 300 }), width: 1000 * GROUND_PER_PX }) {
  const camera = { at: view, focus: vi.fn(), zoom: vi.fn(), fromAbove: vi.fn(), groundAt: vi.fn(() => ({ x: 10, z: 0 }) as { x: number; z: number } | null) };
  const port: WorldCamera = { ...camera, view: () => camera.at, look: (next) => { camera.at = next; } };
  return { camera, port };
}

describe('the World\'s camera behind the canvas\'s one camera', () => {
  it('regression: the camera stored by the World is the board\'s pan and zoom, and leads back to the same view', () => {
    const { camera, port } = world();
    const board = worldBoardCamera(port, () => [], () => STAGE);
    const stored = board.viewport()!;
    expect(stored.zoom).toBeCloseTo(1);
    expect(stored.x).toBeCloseTo(100);
    expect(stored.y).toBeCloseTo(0);
    const before = camera.at;
    board.show(stored);
    expect(camera.at.x).toBeCloseTo(before.x);
    expect(camera.at.z).toBeCloseTo(before.z);
    expect(camera.at.width).toBeCloseTo(before.width);
  });

  it('frames only the objects asked for, and nothing for an object that is not on show', () => {
    const { camera, port } = world();
    const board = worldBoardCamera(port, () => [node('a', 0, 0), node('b', 4000, 0)], () => STAGE);
    board.focusObjects(['a']);
    expect(camera.focus.mock.calls[0]![0].width).toBeCloseTo(300 * GROUND_PER_PX);
    camera.focus.mockClear();
    board.focusObjects(['gone']);
    expect(camera.focus).not.toHaveBeenCalled();
  });

  it('has no board centre while it looks at the HQ, and puts what is pointed there at the field\'s edge', () => {
    const { port } = world({ x: 0, z: 0, width: 20 });
    const board = worldBoardCamera(port, () => [], () => STAGE);
    expect(board.centre()).toBeNull();
    expect(board.pointToBoard({ x: 1, y: 1 })!.x).toBeCloseTo((45 - 50) / GROUND_PER_PX, 1);
  });

  it('regression: a view of the HQ is stored like any other, so the World opens there again', () => {
    const { camera, port } = world({ x: 0, z: 0, width: 20 });
    const board = worldBoardCamera(port, () => [], () => STAGE);
    const stored = board.viewport()!;
    port.look({ x: 90, z: 9, width: 5 });
    board.show(stored);
    expect(camera.at.x).toBeCloseTo(0);
    expect(camera.at.z).toBeCloseTo(0);
    expect(camera.at.width).toBeCloseTo(20);
  });
});
