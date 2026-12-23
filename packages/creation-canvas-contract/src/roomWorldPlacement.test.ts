import { describe, expect, it } from 'vitest';
import {
  addRoomFurniture, CANVAS_ROOM_DESIGN_SCHEMA_VERSION, defaultCanvasRoomDesign, moveRoomFurniture, roomLayoutDesign, updateRoomFloor,
} from './roomDesign.js';
import { canvasRoomDesignFrom, isRoomDesignDocument, roomDesignOf } from './roomDesignRead.js';
import {
  ROOM_DESIGN_WORLD_SCHEMA_VERSION, ROOM_WORLD_REACH, isOnRoomFloor, isWorldPiece, placeRoomFurnitureInWorld, placesPiecesInWorld, roomPieceExtent,
  resizeRoomFloorInWorld, roomPieceReach, roomPieceStanding, settleRoomDesignVersion,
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

describe('the world\'s reach and the floor\'s size never put a piece through a wall', () => {
  const bigFloor = () => ({ ...defaultCanvasRoomDesign(), floor: { width: 60, depth: 60 } });
  /** A sofa stretched 8× and turned a quarter: 7.6 m of footprint either side of its centre along z. */
  const longSofa = () => {
    const { design, furniture } = addRoomFurniture(bigFloor(), { kind: 'sofa' });
    return { design: { ...design, furniture: design.furniture.map((item) => item.id === furniture.id ? { ...item, yaw: Math.PI / 2, scale: [8, 1, 1] as [number, number, number] } : item) }, id: furniture.id };
  };

  it('regression: on a 60×60 floor, a drop the reach would pull back through the wall is refused', () => {
    const { design, id } = longSofa();
    expect(placeRoomFurnitureInWorld(design, id, 0, 31)).toBe(design);
  });

  it('a big piece that fits inside the reach is still placed outside', () => {
    const { design, id } = longSofa();
    const placed = placeRoomFurnitureInWorld(design, id, 40, 0);
    const piece = placed.furniture.find((item) => item.id === id)!;
    expect(roomPieceStanding(placed, piece)).toBe('world');
  });

  it('regression: growing the floor under a piece outside pushes it out through the nearer wall', () => {
    const { design, furniture } = withDesk();
    const outside = placeRoomFurnitureInWorld(design, furniture.id, design.floor.width / 2 + 2, 0);
    const grown = resizeRoomFloorInWorld(outside, { width: outside.floor.width + 6 });
    const piece = grown.furniture.find((item) => item.id === furniture.id)!;
    expect(grown.floor.width).toBe(outside.floor.width + 6);
    expect(roomPieceStanding(grown, piece)).toBe('world');
    expect(grown.schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
  });

  it('refuses a resize that would leave a piece outside crossing a wall', () => {
    const { design, id } = longSofa();
    const outside = placeRoomFurnitureInWorld({ ...design, floor: { width: 40, depth: 40 } }, id, 0, 30);
    expect(roomPieceStanding(outside, outside.furniture.find((item) => item.id === id)!)).toBe('world');
    expect(resizeRoomFloorInWorld(outside, { depth: 60 })).toBe(outside);
  });

  it('a v1 design resizes as updateRoomFloor does', () => {
    const kitchen = roomLayoutDesign('kitchen');
    expect(resizeRoomFloorInWorld(kitchen, { width: 20 })).toEqual(updateRoomFloor(kitchen, { width: 20 }));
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

  it('regression: a v2 document with no piece outside reads as version 1, its pieces on the floor', () => {
    const v2 = { schemaVersion: 2, layout: 'custom', floor: { width: 10, depth: 10 }, wall: { height: 3 }, furniture: [{ id: 'chair-1', kind: 'chair', position: [1, 0, 1], yaw: 0, scale: [1, 1, 1] }] };
    const read = canvasRoomDesignFrom(v2);
    expect(read.schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
    expect(read).toEqual(canvasRoomDesignFrom({ ...v2, schemaVersion: 1 }));
    expect(canvasRoomDesignFrom({ ...v2, furniture: [{ ...v2.furniture[0], position: [20, 0, 0] }] }).schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
  });

  it('is ONE predicate for "is this a room design?": an object with a furniture array, never {}', () => {
    expect(isRoomDesignDocument({ furniture: [] })).toBe(true);
    expect(isRoomDesignDocument(roomLayoutDesign('kitchen'))).toBe(true);
    for (const value of [{}, { furniture: 'x' }, [], null, undefined, 'room', 3]) expect(isRoomDesignDocument(value), JSON.stringify(value)).toBe(false);
  });

  it('regression: a room that never places a piece outside stays a version 1 document', () => {
    const kitchen = roomLayoutDesign('kitchen');
    expect(roundTrip(kitchen)).toEqual(kitchen);
    expect(roundTrip(kitchen).schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
  });
});
