import { describe, expect, it } from 'vitest';
import { contentKeepingStoredRoom, declareRoomSupport } from './roomDesignWrite.js';

const building = { schemaVersion: 3, layout: 'custom', levels: [{ id: 'up' }], furniture: [] };
const flat = { schemaVersion: 2, layout: 'custom', furniture: [] };
const stored = { title: 'HQ', roomDesign: building, roomLayout: 'custom' };

describe('contentKeepingStoredRoom', () => {
  it('regression: an old client writing version 2 over version 3 keeps the stored room and its own other edits', () => {
    expect(contentKeepingStoredRoom(stored, { kind: 'room', content: { title: 'New name', roomDesign: flat, roomLayout: 'kitchen' } }))
      .toEqual({ title: 'New name', roomDesign: building, roomLayout: 'custom' });
  });

  it('regression: a client that declares version 3 may lower the room', () => {
    expect(contentKeepingStoredRoom(stored, declareRoomSupport({ kind: 'room', content: { roomDesign: flat } }))).toBeNull();
  });

  it('keeps the room when the design was dropped altogether, and when the declaration is older than the stored room', () => {
    expect(contentKeepingStoredRoom(stored, { kind: 'room', content: { title: 'HQ' } })).toMatchObject({ roomDesign: building });
    const newer = { roomDesign: { ...building, schemaVersion: 4 } };
    expect(contentKeepingStoredRoom(newer, { kind: 'room', content: { roomDesign: building }, roomSchema: 3 })).toEqual(newer);
  });

  it('leaves alone a write that keeps the version, a room stored below 3, and a new room', () => {
    expect(contentKeepingStoredRoom(stored, { kind: 'room', content: { roomDesign: building } })).toBeNull();
    expect(contentKeepingStoredRoom({ roomDesign: flat }, { kind: 'room', content: { roomDesign: { ...flat, schemaVersion: 1 } } })).toBeNull();
    expect(contentKeepingStoredRoom(undefined, { kind: 'room', content: { roomDesign: flat } })).toBeNull();
  });

  it('regression: a write that keeps the number 3 but leaves out the levels or layers keeps the stored room', () => {
    const emptied = { ...building, levels: undefined };
    expect(contentKeepingStoredRoom(stored, { kind: 'room', content: { roomDesign: emptied } })).toMatchObject({ roomDesign: building });

    const two = { ...building, levels: [{ id: 'up' }, { id: 'attic' }], layers: [{ id: 'walls' }] };
    const keeping = (roomDesign: unknown, roomSchema?: number) =>
      contentKeepingStoredRoom({ roomDesign: two }, { kind: 'room', content: { roomDesign }, ...(roomSchema ? { roomSchema } : {}) });
    expect(keeping({ ...two, levels: [{ id: 'up' }] })).toEqual({ roomDesign: two });
    expect(keeping({ ...two, layers: [] })).toEqual({ roomDesign: two });
    expect(keeping({ ...two, levels: [{ id: 'up' }] }, 3)).toBeNull();
    expect(keeping({ ...two, levels: [...two.levels, { id: 'roof' }] })).toBeNull();
  });

  it('regression: a write that drops a binding or a parent from a piece it keeps, keeps the stored room', () => {
    const at = { position: [0, 0, 0], yaw: 0, scale: [1, 1, 1] };
    const desk = { id: 'desk', kind: 'desk', ...at };
    const lamp = { id: 'lamp', kind: 'lamp', ...at };
    const binding = { kind: 'agent', id: 'writer' };
    const linked = { ...building, furniture: [{ ...desk, binding }, { ...lamp, parentId: 'desk' }] };
    const keeping = (furniture: unknown[], roomSchema?: number) =>
      contentKeepingStoredRoom({ roomDesign: linked }, { kind: 'room', content: { roomDesign: { ...building, furniture } }, ...(roomSchema ? { roomSchema } : {}) });
    expect(keeping([{ ...desk, binding }, { ...lamp, parentId: 'desk' }])).toBeNull();
    expect(keeping([desk, { ...lamp, parentId: 'desk' }])).toEqual({ roomDesign: linked });
    expect(keeping([{ ...desk, binding }, lamp])).toEqual({ roomDesign: linked });
    expect(keeping([desk, lamp], 3)).toBeNull();
    // Taking a piece out is an edit, also when it was the parent of one that stays.
    expect(keeping([{ ...desk, binding }])).toBeNull();
    expect(keeping([lamp])).toBeNull();
  });

  describe('a write that drops the level, layer or model of a piece it keeps', () => {
    const at = { position: [0, 0, 0], yaw: 0, scale: [1, 1, 1] };
    const desk = { id: 'desk', kind: 'desk', ...at };
    const lamp = { id: 'lamp', kind: 'lamp', ...at };
    const placed = { ...desk, levelId: 'up', layerId: 'walls', modelId: 'cad-1' };
    const room = (...furniture: unknown[]) => ({ ...building, layers: [{ id: 'walls' }], furniture });
    const before = room(placed, lamp);
    const keeping = (roomDesign: unknown, roomSchema?: number) =>
      contentKeepingStoredRoom({ roomDesign: before }, { kind: 'room', content: { roomDesign }, ...(roomSchema ? { roomSchema } : {}) });

    it.each(['levelId', 'layerId', 'modelId'])('regression: keeps the stored room without its %s, unless the write declares version 3', (link) => {
      const without = room({ ...placed, [link]: undefined }, lamp);
      expect(keeping(without)).toEqual({ roomDesign: before });
      expect(keeping(without, 3)).toBeNull();
    });

    it('regression: a piece that is nested lets go of its level, and one that moves to another level or layer keeps a link', () => {
      expect(keeping(room({ ...placed, levelId: undefined, parentId: 'lamp' }, lamp))).toBeNull();
      const wider = { ...room({ ...placed, levelId: 'attic', layerId: 'roof' }, lamp), levels: [{ id: 'up' }, { id: 'attic' }], layers: [{ id: 'walls' }, { id: 'roof' }] };
      expect(keeping(wider)).toBeNull();
    });
  });

  it('does not protect a stored design that only carries the number 3', () => {
    expect(contentKeepingStoredRoom({ roomDesign: { ...flat, schemaVersion: 3 } }, { kind: 'room', content: { roomDesign: flat } })).toBeNull();
  });

  it('declares support on rooms only', () => {
    expect(declareRoomSupport({ kind: 'room' })).toEqual({ kind: 'room', roomSchema: 3 });
    expect(declareRoomSupport({ kind: 'note' })).toEqual({ kind: 'note' });
  });
});
