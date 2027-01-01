import { describe, expect, it } from 'vitest';
import {
  MAX_ROOM_LAYERS, MAX_ROOM_LEVELS, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, addRoomLayer, addRoomLevel, canMoveRoomLevel, canRemoveRoomLevel, immovableRoomPieces, isRoomPieceLocked,
  moveRoomLevel, removeRoomLayer, removeRoomLevel, renameRoomLevel, resizeRoomLevel, resizeRoomWalls, roomPieceElevation, setRoomPieceElevation, updateRoomLayer,
  type CanvasRoomDesign, type RoomFurniture,
} from './index.js';

const piece = (id: string, extra: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });
const building = (furniture: readonly RoomFurniture[] = [], extra: Partial<CanvasRoomDesign> = {}): CanvasRoomDesign => ({
  schemaVersion: 3, layout: 'custom', floor: { width: 12, depth: 10 }, wall: { height: 3 }, furniture,
  levels: [
    { id: 'cellar', name: 'Cellar', elevation: -3, height: 3 },
    { id: 'first', name: 'First', elevation: 3, height: 3 },
    { id: 'attic', name: 'Attic', elevation: 6, height: 4 },
  ],
  ...extra,
});
const plain: CanvasRoomDesign = { schemaVersion: 1, layout: 'standup', floor: { width: 12, depth: 10 }, wall: { height: 3 }, furniture: [] };
const floors = (design: CanvasRoomDesign) => Object.fromEntries((design.levels ?? []).map(({ id, elevation, height }) => [id, [elevation, height]]));

describe('the storeys of a building', () => {
  it('puts a new one on top, or digs it under the lowest', () => {
    const up = addRoomLevel(plain, { name: 'Upstairs' })!;
    expect(up.level).toMatchObject({ name: 'Upstairs', elevation: 3, height: 3 });
    expect(up.design.schemaVersion).toBe(ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION);
    expect(addRoomLevel(building(), { name: 'Roof' })!.level.elevation).toBe(10);
    expect(addRoomLevel(building(), { name: 'Vault', below: true })!.level.elevation).toBe(-6);
  });

  it('adds none to a building that has as many as it may', () => {
    const levels = Array.from({ length: MAX_ROOM_LEVELS }, (_, n) => ({ id: `l${n}`, name: `L${n}`, elevation: 3 + n * 3, height: 3 }));
    expect(addRoomLevel(building([], { levels }), { name: 'One more' })).toBeNull();
  });

  it('renames one, and keeps its name when the new one is empty', () => {
    expect(renameRoomLevel(building(), 'first', ' Studio ').levels!.find(({ id }) => id === 'first')!.name).toBe('Studio');
    const design = building();
    expect(renameRoomLevel(design, 'first', '  ')).toBe(design);
  });

  it('lifts what stands on a storey that grows, and digs a basement deeper', () => {
    expect(floors(resizeRoomLevel(building(), 'first', 5))).toEqual({ cellar: [-3, 3], first: [3, 5], attic: [8, 4] });
    expect(floors(resizeRoomLevel(building(), 'cellar', 4))).toEqual({ cellar: [-4, 4], first: [3, 3], attic: [6, 4] });
  });

  it('swaps two neighbours with their own heights, and never a basement with an upper floor', () => {
    const swapped = moveRoomLevel(building(), 'first', 1);
    expect(floors(swapped)).toEqual({ cellar: [-3, 3], attic: [3, 4], first: [7, 3] });
    expect(floors(moveRoomLevel(swapped, 'first', -1))).toEqual(floors(building()));
    expect([canMoveRoomLevel(building(), 'cellar', 1), canMoveRoomLevel(building(), 'first', -1), canMoveRoomLevel(building(), 'attic', 1)]).toEqual([false, false, false]);
  });

  it('deletes only an empty one, so no furniture falls to the ground', () => {
    const design = building([piece('desk-1', { levelId: 'first' })]);
    expect(canRemoveRoomLevel(design, 'first')).toBe(false);
    expect(removeRoomLevel(design, 'first')).toBe(design);
    expect(removeRoomLevel(design, 'attic').levels!.map(({ id }) => id)).toEqual(['cellar', 'first']);
  });

  it('regression: higher walls lift the levels over them, and leave the basement where it is', () => {
    const design = resizeRoomWalls(building(), 4);
    expect(design.wall.height).toBe(4);
    expect(floors(design)).toEqual({ cellar: [-3, 3], first: [4, 3], attic: [7, 4] });
  });
});

describe('the layers of a room', () => {
  it('adds one shown and unlocked, up to the limit', () => {
    expect(addRoomLayer(plain, 'Network')!.layer).toMatchObject({ name: 'Network', visible: true, locked: false });
    const layers = Array.from({ length: MAX_ROOM_LAYERS }, (_, n) => ({ id: `l${n}`, name: `L${n}`, visible: true, locked: false }));
    expect(addRoomLayer(building([], { layers }), 'One more')).toBeNull();
  });

  it('keeps a locked one, and the name of one renamed to nothing', () => {
    const { design, layer } = addRoomLayer(plain, 'Network')!;
    const locked = updateRoomLayer(design, layer.id, { locked: true, name: ' ' });
    expect(locked.layers).toEqual([{ ...layer, locked: true }]);
    expect(removeRoomLayer(locked, layer.id).layers).toHaveLength(1);
    expect(removeRoomLayer(design, layer.id).layers).toBeUndefined();
  });

  it('locks a piece with the whole family it is joined to', () => {
    const design = building(
      [piece('desk-1', { layerId: 'net' }), piece('lamp-1', { kind: 'lamp', parentId: 'desk-1' }), piece('sofa-1', { kind: 'sofa' })],
      { layers: [{ id: 'net', name: 'Network', visible: true, locked: true }] },
    );
    expect(['desk-1', 'lamp-1', 'sofa-1'].map((id) => isRoomPieceLocked(design, id))).toEqual([true, true, false]);
  });

  it('a locked piece holds what it is nested in, and that piece\'s own parents, but not its neighbours there', () => {
    const design = building([
      piece('desk-1'), piece('shelf-1', { parentId: 'desk-1' }), piece('lamp-1', { parentId: 'shelf-1', layerId: 'net' }), piece('bulb-1', { parentId: 'lamp-1' }),
      piece('book-1', { parentId: 'shelf-1' }), piece('sofa-1'),
    ], { layers: [{ id: 'net', name: 'Network', visible: true, locked: true }] });
    expect([...immovableRoomPieces(design)].sort()).toEqual(['bulb-1', 'desk-1', 'lamp-1', 'shelf-1']);
    expect(design.furniture.filter(({ id }) => isRoomPieceLocked(design, id)).map(({ id }) => id)).toEqual(['desk-1', 'shelf-1', 'lamp-1', 'bulb-1']);
  });
});

describe('how high a piece stands', () => {
  const design = building([piece('desk-1', { levelId: 'first', position: [1, 1, 1] }), piece('lamp-1', { kind: 'lamp', parentId: 'desk-1', position: [0, 0.5, 0] })]);

  it('is measured from the floor of its level, the piece it is inside counted', () => {
    expect(roomPieceElevation(design, 'desk-1')).toBeCloseTo(1);
    expect(roomPieceElevation(design, 'lamp-1')).toBeCloseTo(1.5);
  });

  it('is set from the same floor', () => {
    const raised = setRoomPieceElevation(design, 'lamp-1', 2);
    expect(raised.furniture[1]!.position[1]).toBeCloseTo(1);
    expect(roomPieceElevation(raised, 'lamp-1')).toBeCloseTo(2);
    expect(setRoomPieceElevation(design, 'lamp-1', Number.NaN)).toBe(design);
  });
});
