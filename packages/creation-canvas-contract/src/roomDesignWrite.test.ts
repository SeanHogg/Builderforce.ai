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

  it('declares support on rooms only', () => {
    expect(declareRoomSupport({ kind: 'room' })).toEqual({ kind: 'room', roomSchema: 3 });
    expect(declareRoomSupport({ kind: 'note' })).toEqual({ kind: 'note' });
  });
});
