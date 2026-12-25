import { describe, expect, it } from 'vitest';
import { ROOM_FURNITURE_SPECS, STANDUP_ROOM, defaultCanvasRoomDesign, roomDesignSeats, roomLayoutDesign } from './roomDesign.js';
import { canvasRoomDesignFrom } from './roomDesignRead.js';

describe('the standup room is the Agent World design\'s presetDesign(\'standup\') (M:1465-1474)', () => {
  it('is the design\'s open room: a 12 × 9 floor and 2.4 walls you see over', () => {
    const design = defaultCanvasRoomDesign();
    expect(design.floor).toEqual({ width: 12, depth: 9 });
    expect(design.wall).toEqual({ height: 2.4 });
    expect(design.layout).toBe('standup');
    expect(roomLayoutDesign('standup')).toEqual(design);
  });

  it('holds the design\'s furniture in its order, with the design\'s ids', () => {
    expect(defaultCanvasRoomDesign().furniture.map((piece) => piece.id)).toEqual([
      'rug-1', 'tableRound-1', 'chair-1', 'chair-2', 'chair-3', 'chair-4', 'chair-5', 'chair-6',
      'whiteboard-1', 'screen-1', 'fridge-1', 'counter-1', 'plant-1', 'sofa-1', 'lamp-1',
    ]);
  });

  it('turns every chair to face the table (a chair faces its −Z)', () => {
    for (const chair of defaultCanvasRoomDesign().furniture.filter((piece) => piece.kind === 'chair')) {
      const [x, , z] = chair.position;
      expect(Math.hypot(x, z)).toBeCloseTo(STANDUP_ROOM.chairRing);
      // −Z turned by the yaw points back at the centre.
      const facing = [-Math.sin(chair.yaw), -Math.cos(chair.yaw)];
      expect(facing[0]! * -x + facing[1]! * -z).toBeCloseTo(STANDUP_ROOM.chairRing);
    }
  });

  it('draws the table at the design\'s radius and the rug at the design\'s size', () => {
    const [rug, table] = defaultCanvasRoomDesign().furniture;
    expect(table!.scale[0] * ROOM_FURNITURE_SPECS.tableRound.footprint[0]).toBeCloseTo(STANDUP_ROOM.tableRadius * 2);
    expect(table!.scale[1] * ROOM_FURNITURE_SPECS.tableRound.footprint[1]).toBeCloseTo(STANDUP_ROOM.tableHeight);
    expect(rug!.scale[0] * ROOM_FURNITURE_SPECS.rug.footprint[0]).toBeCloseTo(3.4);
    expect(rug!.scale[2] * ROOM_FURNITURE_SPECS.rug.footprint[2]).toBeCloseTo(2.4);
  });

  it('hangs the board wall (whiteboard and screen) on the back wall at the design\'s heights, under the walls', () => {
    const furniture = defaultCanvasRoomDesign().furniture;
    const back = -STANDUP_ROOM.floorDepth / 2 + STANDUP_ROOM.onBackWall;
    const whiteboard = furniture.find((piece) => piece.kind === 'whiteboard')!;
    const screen = furniture.find((piece) => piece.kind === 'screen')!;
    expect(whiteboard.position).toEqual([2.6, 1.45, back]);
    expect(screen.position).toEqual([-2.6, 1.6, back]);
    for (const piece of [whiteboard, screen]) expect(piece.position[1] + ROOM_FURNITURE_SPECS[piece.kind].footprint[1] / 2).toBeLessThan(STANDUP_ROOM.wallHeight);
  });

  it('seats eight: six chairs and the sofa\'s two', () => {
    expect(roomDesignSeats(defaultCanvasRoomDesign())).toHaveLength(8);
  });

  it('stands every piece on its floor, so the defensive reader reads it back unchanged', () => {
    const design = defaultCanvasRoomDesign();
    for (const { position: [x, , z] } of design.furniture) {
      expect(Math.abs(x)).toBeLessThanOrEqual(STANDUP_ROOM.floorWidth / 2);
      expect(Math.abs(z)).toBeLessThanOrEqual(STANDUP_ROOM.floorDepth / 2);
    }
    expect(canvasRoomDesignFrom(JSON.parse(JSON.stringify(design)))).toEqual(design);
  });

  it('is a fresh design every call', () => {
    const a = defaultCanvasRoomDesign(), b = defaultCanvasRoomDesign();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.furniture).not.toBe(b.furniture);
  });

  it('regression: the standup room is no longer the closed table-only room with 4.2 walls', () => {
    const design = defaultCanvasRoomDesign();
    expect(design.wall.height).toBeLessThan(4.2);
    expect(design.furniture.length).toBeGreaterThan(1);
    expect(roomDesignSeats(design).length).toBeGreaterThan(0);
  });
});
