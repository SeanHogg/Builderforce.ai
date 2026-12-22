import { describe, expect, it } from 'vitest';
import { addRoomFurniture, CANVAS_ROOM_DESIGN_SCHEMA_VERSION, defaultCanvasRoomDesign, moveRoomFurniture, roomLayoutDesign } from './roomDesign.js';
import { canvasRoomDesignFrom, roomDesignOf } from './roomDesignRead.js';
import {
  ROOM_DESIGN_WORLD_SCHEMA_VERSION, ROOM_WORLD_REACH, isOnRoomFloor, isWorldPiece, placeRoomFurnitureInWorld, placesPiecesInWorld, roomPieceExtent,
  roomPieceReach, roomPieceStanding, settleRoomDesignVersion,
} from './roomWorldPlacement.js';

const withDesk = () => addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
/** What a Download then an Upload does to a design: JSON out, the ONE reader back in. */
const roundTrip = (design: unknown) => canvasRoomDesignFrom(JSON.parse(JSON.stringify(design)));

describe('placeRoomFurnitureInWorld', () => {
  it('on the floor, is the room\'s own placement rule', () => {
    const { design, furniture } = withDesk();
    expect(placeRoomFurnitureInWorld(design, furniture.id, 1, 1)).toEqual(moveRoomFurniture(design, furniture.id, 1, 1));
    expect(placeRoomFurnitureInWorld(design, furniture.id, 1, 1).schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
  });

  it('off the floor, stands the piece where it was dropped and writes version 2', () => {
    const { design, furniture } = withDesk();
    const placed = placeRoomFurnitureInWorld(design, furniture.id, 20, -15);
    expect(placed.furniture.at(-1)!.position).toEqual([20, 0, -15]);
    expect(placed.schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
    expect(placed.furniture.at(-1)!.yaw).toBe(furniture.yaw);
  });

  it('clamps a drop past the world\'s edge to its reach', () => {
    const { design, furniture } = withDesk();
    const placed = placeRoomFurnitureInWorld(design, furniture.id, 500, -500).furniture.at(-1)!;
    expect(placed.position[0]).toBe(ROOM_WORLD_REACH.maxX);
    expect(placed.position[2]).toBe(ROOM_WORLD_REACH.minZ);
  });

  it('keeps a wall piece\'s height when it stands outside', () => {
    const { design, furniture } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'screen' });
    expect(placeRoomFurnitureInWorld(design, furniture.id, 25, 0).furniture.at(-1)!.position).toEqual([25, 1.4, 0]);
  });

  it('leaves the design untouched for an unknown piece or a non-finite drop', () => {
    const { design, furniture } = withDesk();
    expect(placeRoomFurnitureInWorld(design, 'nope', 20, 0)).toBe(design);
    expect(placeRoomFurnitureInWorld(design, furniture.id, Number.NaN, 0)).toBe(design);
  });
});

describe('pieces against the walls', () => {
  const floor = { width: 14, depth: 10 };
  const sofa = (x: number, yaw = 0) => ({ kind: 'sofa' as const, position: [x, 0, 0] as [number, number, number], yaw, scale: [1, 1, 1] as [number, number, number] });

  it('regression: a v2 piece centred just off the floor whose footprint straddles the wall is through it, not in the world', () => {
    expect(roomPieceStanding({ schemaVersion: 2, floor }, sofa(7.2))).toBe('through-wall');
    expect(isWorldPiece({ schemaVersion: 2, floor }, sofa(7.2))).toBe(false);
  });

  it('a footprint wholly on the floor or wholly outside (turned by its yaw) is fine', () => {
    expect(roomPieceStanding({ schemaVersion: 2, floor }, sofa(0))).toBe('floor');
    expect(roomPieceStanding({ schemaVersion: 2, floor }, sofa(7.5, Math.PI / 2))).toBe('world');
    expect(roomPieceExtent(sofa(0, Math.PI / 2)).x).toBeCloseTo(0.45);
  });

  it('regression: a drop that straddles the wall is pushed clear of it, never left through it', () => {
    const { design, furniture } = addRoomFurniture({ ...defaultCanvasRoomDesign(), floor: { ...defaultCanvasRoomDesign().floor, ...floor } }, { kind: 'sofa' });
    const placed = placeRoomFurnitureInWorld(design, furniture.id, 7.2, 0);
    const piece = placed.furniture.find((item) => item.id === furniture.id)!;
    expect(roomPieceStanding(placed, piece)).toBe('world');
    expect(piece.position[0]).toBeCloseTo(7 + roomPieceExtent(piece).x);
  });

  it('regression: a design whose last piece in the world comes back inside goes back to version 1', () => {
    const { design, furniture } = withDesk();
    const outside = placeRoomFurnitureInWorld(design, furniture.id, 20, 0);
    expect(outside.schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
    expect(placeRoomFurnitureInWorld(outside, furniture.id, 0, 0).schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
    expect(settleRoomDesignVersion({ ...outside, furniture: [] }).schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
    expect(settleRoomDesignVersion(outside)).toBe(outside);
  });
});

describe('the world reach', () => {
  it('is never narrower than the room\'s own floor', () => {
    expect(roomPieceReach({ width: 120, depth: 100 })).toEqual({ minX: -60, maxX: 60, minZ: -50, maxZ: 50 });
    expect(roomPieceReach({ width: 14, depth: 10 })).toEqual({ ...ROOM_WORLD_REACH });
  });

  it('knows the floor\'s edge and the versions that place pieces in the world', () => {
    expect(isOnRoomFloor({ width: 10, depth: 8 }, 5, -4)).toBe(true);
    expect(isOnRoomFloor({ width: 10, depth: 8 }, 5.01, 0)).toBe(false);
    expect(placesPiecesInWorld(2)).toBe(true);
    expect(placesPiecesInWorld(1)).toBe(false);
    expect(placesPiecesInWorld(undefined)).toBe(false);
    expect(placesPiecesInWorld('2')).toBe(false);
  });

  it('calls a v2 piece centred off the floor a world piece, and nothing in a v1 design', () => {
    const floor = { width: 10, depth: 8 };
    expect(isWorldPiece({ schemaVersion: 2, floor }, { position: [20, 0, 0] })).toBe(true);
    expect(isWorldPiece({ schemaVersion: 2, floor }, { position: [4, 0, 0] })).toBe(false);
    expect(isWorldPiece({ schemaVersion: 1, floor }, { position: [20, 0, 0] })).toBe(false);
  });
});

describe('the .room.json format', () => {
  it('regression: a piece placed outside HQ round-trips through Download / Upload unchanged', () => {
    const { design, furniture } = withDesk();
    const placed = placeRoomFurnitureInWorld(design, furniture.id, 20, -15);
    expect(roundTrip(placed)).toEqual(placed);
    expect(roomDesignOf({ roomDesign: JSON.parse(JSON.stringify(placed)) })).toEqual(placed);
  });

  it('regression: a v1 .room.json still loads exactly as before (pieces clamped onto its floor)', () => {
    const v1 = { schemaVersion: 1, layout: 'custom', floor: { width: 10, depth: 10 }, wall: { height: 3 }, furniture: [{ id: 'chair-1', kind: 'chair', position: [99, 0, -99], yaw: 0, scale: [1, 1, 1] }] };
    const read = canvasRoomDesignFrom(v1);
    expect(read.schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
    expect(read.furniture[0]!.position).toEqual([5, 0, -5]);
    const { schemaVersion: _none, ...unversioned } = v1;
    expect(canvasRoomDesignFrom(unversioned)).toEqual(read);
  });

  it('regression: a room that never places a piece outside stays a version 1 document', () => {
    const kitchen = roomLayoutDesign('kitchen');
    expect(roundTrip(kitchen)).toEqual(kitchen);
    expect(roundTrip(kitchen).schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
  });
});
