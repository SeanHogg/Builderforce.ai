import { describe, expect, it } from 'vitest';
import {
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION, MAX_ROOM_NESTING_DEPTH, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, ROOM_DESIGN_WORLD_SCHEMA_VERSION,
  addRoomFurniture, canvasRoomDesignFrom, isRoomDesignReadOnly, lockedRoomPieces, moveRoomFurniture, nestRoomFurniture, placeRoomFurnitureInWorld,
  placedRoomFurniture, removeRoomFurniture, roomDesignSeats, roomLayoutDesign, roomLevelPieces, roomNestingProblems, roomPieceChildren,
  roomPieceWorldTransform, setRoomLayers, setRoomLevels, settleRoomDesignVersion, turnRoomFurniture, updateRoomFurniture, visibleRoomFurniture,
  type CanvasRoomDesign, type RoomFurniture,
} from './index.js';

const piece = (id: string, extra: Partial<RoomFurniture> = {}): RoomFurniture =>
  ({ id, kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });
const levels = [{ id: 'up', name: 'Upstairs', elevation: 4, height: 3 }, { id: 'cellar', name: 'Cellar', elevation: -3, height: 2.5 }];
const layers = [{ id: 'net', name: 'Network', visible: true, locked: false }, { id: 'furn', name: 'Furniture', visible: true, locked: false }];
const building = (furniture: readonly RoomFurniture[]): CanvasRoomDesign =>
  ({ schemaVersion: 3, layout: 'custom', floor: { width: 12, depth: 10 }, wall: { height: 3 }, levels, layers, furniture });
const roundTrip = (design: unknown): CanvasRoomDesign => canvasRoomDesignFrom(JSON.parse(JSON.stringify(design)));
const at = (design: CanvasRoomDesign, id: string) => roomPieceWorldTransform(design, id)!;

describe('reading schema 3', () => {
  it('keeps every structure field and the building-sized measures', () => {
    const design = building([
      piece('desk-1', { levelId: 'up', layerId: 'furn', modelId: 'office-7', binding: { kind: 'agent', id: 'a1' }, position: [1, 20, 2], scale: [20, 1, 0.05] }),
      piece('lamp-1', { kind: 'lamp', parentId: 'desk-1', position: [0.2, -0.5, 0.1] }),
    ]);
    const read = roundTrip(design);
    expect(read).toEqual({ ...design, levels: [levels[1], levels[0]] });
    expect(roundTrip(read)).toEqual(read);
  });

  it.each(['standup', 'boardroom', 'kitchen', 'openPlan'])('leaves the version 1 %s as it is, whatever it is read or settled by', (layout) => {
    const v1 = roomLayoutDesign(layout);
    const read = roundTrip(v1);
    expect(read).toEqual(v1);
    expect(settleRoomDesignVersion(read)).toBe(read);
    expect(visibleRoomFurniture(read)).toBe(read.furniture);
  });

  it('reads the same pieces as version 2 and version 3, and writes neither newer than it needs', () => {
    const { design, furniture } = addRoomFurniture(roomLayoutDesign('kitchen'), { kind: 'sofa' });
    const v2 = placeRoomFurnitureInWorld(design, furniture.id, 20, 0);
    expect(v2.schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
    expect(roundTrip(v2)).toEqual(v2);
    expect(roundTrip({ ...v2, schemaVersion: 3 })).toEqual(v2);
    expect(roundTrip({ ...roomLayoutDesign('kitchen'), schemaVersion: 3 }).schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
  });

  it('keeps the old limits for the old versions', () => {
    const tall = { furniture: [piece('desk-1', { position: [0, 200, 0], scale: [50, 0.01, 1] })] };
    expect(roundTrip({ ...tall, schemaVersion: 1 }).furniture[0]).toMatchObject({ position: [0, 10, 0], scale: [8, 0.2, 1] });
    expect(roundTrip({ ...tall, schemaVersion: 3 }).furniture[0]).toMatchObject({ position: [0, 200, 0], scale: [50, 0.01, 1] });
  });

  it('regression: a design a newer client wrote keeps its version, so no host writes it back without what it could not read', () => {
    const newer = roundTrip({ ...building([piece('desk-1')]), schemaVersion: 4, rooftops: ['garden'] });
    expect(newer.schemaVersion).toBe(4);
    expect(isRoomDesignReadOnly(newer)).toBe(true);
    expect(settleRoomDesignVersion({ ...newer, furniture: [], levels: [], layers: [] }).schemaVersion).toBe(4);
    expect(isRoomDesignReadOnly(building([]))).toBe(false);
  });

  it('cuts references that lead nowhere and keeps the pieces', () => {
    const read = roundTrip(building([
      piece('a', { parentId: 'b', position: [90, 0, 0] }), piece('b', { parentId: 'a' }), piece('self', { parentId: 'self' }),
      piece('lost', { parentId: 'gone', levelId: 'up' }), piece('odd', { levelId: 'attic', layerId: 'none', binding: { kind: 'planet', id: 'x' } as never }),
      piece('child', { parentId: 'b', levelId: 'up' }),
    ]));
    expect(read.furniture.map((item) => item.id)).toEqual(['a', 'b', 'self', 'lost', 'odd', 'child']);
    expect(roomNestingProblems(read.furniture).size).toBe(0);
    expect(read.furniture.filter((item) => item.parentId).map((item) => item.id)).toHaveLength(2);
    expect(read.furniture[3]).toEqual(piece('lost', { levelId: 'up' }));
    expect(read.furniture[4]).toEqual(piece('odd'));
    expect(read.furniture[5]).toEqual(piece('child', { parentId: 'b' }));
  });

  it('cuts a chain at the depth limit, once', () => {
    const chain = Array.from({ length: MAX_ROOM_NESTING_DEPTH + 4 }, (_, i) => piece(`p${i}`, i ? { parentId: `p${i - 1}` } : {}));
    expect(roomNestingProblems(chain).get(`p${MAX_ROOM_NESTING_DEPTH + 1}`)).toBe('too-deep');
    const read = roundTrip(building(chain.reverse()));
    expect(read.furniture.filter((item) => !item.parentId).map((item) => item.id)).toEqual([`p${MAX_ROOM_NESTING_DEPTH + 1}`, 'p0']);
  });
});

describe('where a nested piece stands', () => {
  const nested = building([
    piece('desk-1', { levelId: 'up', position: [2, 0.5, 1], yaw: Math.PI / 2, scale: [3, 1, 1] }),
    piece('lamp-1', { kind: 'lamp', parentId: 'desk-1', position: [1, 0.74, 0], yaw: 0.25 }),
  ]);

  it('counts the level, the parent and its turn, and not the parent\'s scale', () => {
    const { position, yaw } = at(nested, 'lamp-1');
    expect(position[0]).toBeCloseTo(2);
    expect(position[1]).toBeCloseTo(5.24);
    expect(position[2]).toBeCloseTo(0);
    expect(yaw).toBeCloseTo(Math.PI / 2 + 0.25);
    expect(placedRoomFurniture(nested)[1]).toMatchObject({ id: 'lamp-1', position, yaw, scale: [1, 1, 1] });
    expect(roomPieceWorldTransform(nested, 'nope')).toBeNull();
  });

  it('carries the child when the parent moves or turns, and removes them together', () => {
    const turned = turnRoomFurniture(moveRoomFurniture(nested, 'desk-1', 0, 0), 'desk-1', -Math.PI / 2);
    expect(at(turned, 'lamp-1').position[0]).toBeCloseTo(1);
    expect(at(turned, 'lamp-1').position[2]).toBeCloseTo(0);
    expect(removeRoomFurniture(nested, 'desk-1').furniture).toEqual([]);
    expect(roomPieceChildren(nested, 'desk-1').map((item) => item.id)).toEqual(['lamp-1']);
  });

  it('puts a dragged nested piece where it was dropped, in the World too', () => {
    for (const move of [moveRoomFurniture, placeRoomFurnitureInWorld]) {
      const { position } = at(move(nested, 'lamp-1', 3, -2), 'lamp-1');
      expect([position[0], position[2]]).toEqual([expect.closeTo(3), expect.closeTo(-2)]);
      expect(position[1]).toBeCloseTo(5.24);
    }
  });

  it('seats people on the level their chair is on', () => {
    expect(roomDesignSeats(building([piece('chair-1', { kind: 'chair', levelId: 'up' })]))[0]!.position[1]).toBe(4);
  });
});

describe('nesting a piece', () => {
  const design = building([piece('desk-1', { levelId: 'up', position: [2, 0, 1], yaw: 1 }), piece('lamp-1', { kind: 'lamp', position: [3, 0.7, 2], yaw: 0.5 }), piece('rug-1', { kind: 'rug' })]);

  it('keeps it where it stands, in and out', () => {
    const before = at(design, 'lamp-1');
    const inside = nestRoomFurniture(design, 'lamp-1', 'desk-1');
    expect(inside.problem).toBeNull();
    const out = nestRoomFurniture(inside.design, 'lamp-1', null).design;
    for (const next of [inside.design, out]) {
      at(next, 'lamp-1').position.forEach((side, axis) => expect(side).toBeCloseTo(before.position[axis]!));
      expect(at(next, 'lamp-1').yaw).toBeCloseTo(before.yaw);
    }
    // Out of the desk, it is still upstairs.
    expect(out.furniture[1]).toMatchObject({ levelId: 'up' });
  });

  it('refuses a cycle, an unknown parent and a chain too deep, changing nothing', () => {
    const inside = nestRoomFurniture(design, 'lamp-1', 'desk-1').design;
    expect(nestRoomFurniture(inside, 'desk-1', 'lamp-1')).toEqual({ design: inside, problem: 'cycle' });
    expect(nestRoomFurniture(design, 'lamp-1', 'lamp-1')).toEqual({ design, problem: 'cycle' });
    expect(nestRoomFurniture(design, 'lamp-1', 'gone')).toEqual({ design, problem: 'unknown-parent' });
    const chain = building([piece('top'), ...Array.from({ length: MAX_ROOM_NESTING_DEPTH + 1 }, (_, i) => piece(`p${i}`, i ? { parentId: `p${i - 1}` } : {}))]);
    expect(nestRoomFurniture(chain, 'p0', 'top').problem).toBe('too-deep');
  });

  it('cannot be set by a plain edit', () => {
    expect(updateRoomFurniture(design, 'lamp-1', { parentId: 'lamp-1' } as never).furniture[1]).not.toHaveProperty('parentId');
  });
});

describe('levels and layers', () => {
  const design = building([
    piece('desk-1', { levelId: 'up', layerId: 'furn' }), piece('router-1', { kind: 'lamp', parentId: 'desk-1', layerId: 'net' }), piece('plant-1', { kind: 'plant' }),
  ]);
  const ids = (pieces: readonly RoomFurniture[]) => pieces.map((item) => item.id);

  it('finds the pieces of a level, the nested ones included', () => {
    expect(ids(roomLevelPieces(design, 'up'))).toEqual(['desk-1', 'router-1']);
    expect(ids(roomLevelPieces(design, null))).toEqual(['plant-1']);
  });

  it('hides and locks a layer with everything nested in its pieces', () => {
    const set = (id: string, patch: object) => setRoomLayers(design, layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)));
    expect(ids(visibleRoomFurniture(set('furn', { visible: false })))).toEqual(['plant-1']);
    expect(ids(visibleRoomFurniture(set('net', { visible: false })))).toEqual(['desk-1', 'plant-1']);
    expect([...lockedRoomPieces(set('furn', { locked: true }))]).toEqual(['desk-1', 'router-1']);
  });

  it('frees the pieces of a level or layer that is removed, and is a plain room again once nothing is left', () => {
    const grounded = setRoomLayers(setRoomLevels(design, []), []);
    expect(grounded).not.toHaveProperty('levels');
    expect(grounded.furniture[0]).toEqual(piece('desk-1'));
    expect(grounded.schemaVersion).toBe(ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION);
    expect(nestRoomFurniture(grounded, 'router-1', null).design.schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
  });
});
