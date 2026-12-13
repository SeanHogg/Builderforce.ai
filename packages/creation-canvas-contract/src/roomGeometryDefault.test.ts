import { describe, expect, it } from 'vitest';
import { STANDUP_ROOM, defaultCanvasRoomDesign, roomDesignGeometry } from './roomDesign.js';
import { DEFAULT_ROOM_GEOMETRY } from './roomGeometryDefault.js';

describe('DEFAULT_ROOM_GEOMETRY', () => {
  it('regression: is the standup room, derived from the default design and not restated', () => {
    expect(DEFAULT_ROOM_GEOMETRY).toEqual(roomDesignGeometry(defaultCanvasRoomDesign()));
    expect(DEFAULT_ROOM_GEOMETRY.halfWidth).toBe(STANDUP_ROOM.floorWidth / 2);
    expect(DEFAULT_ROOM_GEOMETRY.halfDepth).toBe(STANDUP_ROOM.floorDepth / 2);
    expect(DEFAULT_ROOM_GEOMETRY.wallZ).toBe(-STANDUP_ROOM.floorDepth / 2);
  });

  it('regression: is frozen, because every room without a design shares it by reference', () => {
    expect(Object.isFrozen(DEFAULT_ROOM_GEOMETRY)).toBe(true);
  });

  it('regression: is frozen deep — the rest-surface list and every surface in it', () => {
    expect(DEFAULT_ROOM_GEOMETRY.rests.length).toBeGreaterThan(0);
    expect(Object.isFrozen(DEFAULT_ROOM_GEOMETRY.rests)).toBe(true);
    for (const rest of DEFAULT_ROOM_GEOMETRY.rests) expect(Object.isFrozen(rest)).toBe(true);
  });
});
