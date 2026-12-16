import { describe, expect, it } from 'vitest';
import { ROOM_ROTATE_STEP, addRoomFurniture, defaultCanvasRoomDesign, turnRoomFurniture } from './roomDesign.js';

describe('turnRoomFurniture — the ONE turn rule (designer and world)', () => {
  it('turns a floor piece about Y by the step, and marks the design custom', () => {
    const { design, furniture } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'sofa', yaw: 0.5 });
    const turned = turnRoomFurniture(design, furniture.id, ROOM_ROTATE_STEP);
    expect(turned.furniture.find((item) => item.id === furniture.id)?.yaw).toBeCloseTo(0.5 + Math.PI / 12);
    expect(turned.layout).toBe('custom');
  });

  it('never turns a wall-mounted piece, an unknown piece, or by a non-finite amount: the same design comes back', () => {
    const { design, furniture } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'screen' });
    expect(turnRoomFurniture(design, furniture.id, ROOM_ROTATE_STEP)).toBe(design);
    expect(turnRoomFurniture(design, 'missing-1', ROOM_ROTATE_STEP)).toBe(design);
    const sofa = addRoomFurniture(design, { kind: 'sofa' });
    expect(turnRoomFurniture(sofa.design, sofa.furniture.id, Number.NaN)).toBe(sofa.design);
  });
});
