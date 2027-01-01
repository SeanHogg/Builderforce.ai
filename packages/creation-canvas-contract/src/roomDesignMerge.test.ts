import { describe, expect, it } from 'vitest';
import { canvasRoomDesignFrom } from './roomDesignRead.js';
import { reapplyRoomEdit } from './roomDesignMerge.js';
import type { CanvasRoomDesign, RoomFurniture } from './roomDocument.js';

const piece = (id: string, x = 0, extra: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind: 'desk', position: [x, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });
const room = (furniture: RoomFurniture[], extra: Partial<CanvasRoomDesign> = {}): CanvasRoomDesign =>
  canvasRoomDesignFrom({ schemaVersion: 1, layout: 'custom', floor: { width: 20, depth: 10 }, wall: { height: 3 }, furniture, ...extra });
const at = (design: CanvasRoomDesign) => Object.fromEntries(design.furniture.map(({ id, position }) => [id, position[0]]));

describe('an edit made again on a room that changed', () => {
  const base = room([piece('desk-1'), piece('desk-2'), piece('desk-3')]);

  it('regression: keeps what each side changed, and removes what either removed', () => {
    const mine = room([piece('desk-1', 2), piece('desk-2')], { floor: { width: 24, depth: 10 } });
    const theirs = room([piece('desk-1'), piece('desk-2', 4), piece('desk-3'), piece('desk-4', 6)], { wall: { height: 4 } });
    const again = reapplyRoomEdit(base, mine, theirs);
    expect(at(again)).toEqual({ 'desk-1': 2, 'desk-2': 4, 'desk-4': 6 });
    expect([again.floor.width, again.wall.height]).toEqual([24, 4]);
    expect(at(reapplyRoomEdit(base, room([...base.furniture, piece('desk-4', 1)]), room([piece('desk-1')])))).toEqual({ 'desk-1': 0, 'desk-4': 1 });
  });

  it('where both changed the same piece, the edit that is made again stands', () => {
    const mine = room([piece('desk-1', 2), piece('desk-2'), piece('desk-3')]);
    expect(at(reapplyRoomEdit(base, mine, room([piece('desk-1', 5), piece('desk-2'), piece('desk-3')])))).toMatchObject({ 'desk-1': 2 });
  });

  it('regression: two pieces added under the same id are both kept, with what is nested in the renamed one', () => {
    const mine = room([...base.furniture, piece('desk-4', 1), piece('lamp-1', 0, { kind: 'lamp', parentId: 'desk-4' })], { schemaVersion: 3 });
    const again = reapplyRoomEdit(base, mine, room([...base.furniture, piece('desk-4', 7)]));
    expect(at(again)).toMatchObject({ 'desk-4': 7, 'desk-5': 1 });
    expect(again.furniture.find(({ id }) => id === 'lamp-1')?.parentId).toBe('desk-5');
  });

  it('regression: an edit the room already holds changes nothing when it is made again', () => {
    const layers = [{ id: 'layer-1', name: 'Network', visible: true, locked: false }];
    const mine = room([...base.furniture, piece('desk-4', 1, { layerId: 'layer-1' }), piece('lamp-1', 0, { kind: 'lamp', parentId: 'desk-4' })], { schemaVersion: 3, layers });
    const once = reapplyRoomEdit(base, mine, room([piece('desk-1', 5), piece('desk-2'), piece('desk-3')]));
    expect(once.furniture).toHaveLength(5);
    expect(reapplyRoomEdit(base, mine, once)).toEqual(once);
  });

  it('regression: a piece like the one in the other room is still renamed when what it is nested in is', () => {
    const lamp = piece('lamp-1', 0, { kind: 'lamp', parentId: 'desk-4' });
    const mine = room([...base.furniture, lamp, piece('desk-4', 1)], { schemaVersion: 3 });
    const again = reapplyRoomEdit(base, mine, room([...base.furniture, piece('desk-4', 7), lamp], { schemaVersion: 3 }));
    expect(again.furniture.filter(({ kind }) => kind === 'lamp').map(({ id, parentId }) => [id, parentId])).toEqual([['lamp-1', 'desk-4'], ['lamp-2', 'desk-5']]);
  });

  it('a level or a layer that is gone takes no piece with it', () => {
    const layers = [{ id: 'layer-1', name: 'Network', visible: true, locked: false }];
    const before = room([piece('desk-1', 0, { layerId: 'layer-1' })], { schemaVersion: 3, layers });
    const mine = room([piece('desk-1', 3, { layerId: 'layer-1' })], { schemaVersion: 3, layers });
    const again = reapplyRoomEdit(before, mine, room([piece('desk-1')]));
    expect(at(again)).toEqual({ 'desk-1': 3 });
    expect(again.furniture[0]!.layerId).toBeUndefined();
    expect(again.schemaVersion).toBe(1);
  });
});
