import { defaultCanvasRoomDesign, roomDesignGeometry, type RoomGeometry } from './roomDesign.js';

const geometry = roomDesignGeometry(defaultCanvasRoomDesign());

/**
 * The standup room's geometry — what every placement meant before rooms could be designed.
 * The ONE definition: the host's placement arithmetic (`lib/canvas/roomSession.ts`) and the
 * shared stage's room context (`@builderforce/stage3d`) both read it, so the fallback IS
 * the default room and not a second description of it.
 *
 * Frozen, because it is shared by reference: a consumer that mutated it would move every
 * placement in every room that has no design of its own. Frozen DEEP: the list of rest
 * surfaces and each surface in it, not just the outer object.
 */
export const DEFAULT_ROOM_GEOMETRY: RoomGeometry = Object.freeze({
  ...geometry,
  rests: Object.freeze(geometry.rests.map((rest) => Object.freeze({ ...rest }))),
});
