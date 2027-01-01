/**
 * `room` — the shape a `room` canvas object carries: the DESIGN of the session's
 * room (its floor, its walls, and the furniture standing in it), and the pure
 * operations that edit it. The entry point of the room modules: the document
 * (`roomDocument.ts`), the presets (`roomLayouts.ts`), the readings the room derives
 * from a design (`roomReadings.ts`) and a building's structure (`roomStructure.ts`)
 * are re-exported here.
 *
 * ── WHY THIS IS IN THE CONTRACT ────────────────────────────────────────────
 * Same reason `world.ts` is: the canvas draws this shape as a real WebGL room
 * (the World's HQ room, `RoomFurnitureLayer` in `@builderforce/stage3d`), Brain edits the SAME
 * field through `MUTABLE_FIELDS['room']`, the marketplace snapshots it as a
 * listing, and the API's Stage harness reads it back to say whether it is
 * sellable. Four readers of one document, so the document is declared once,
 * transport-neutral (no React, no Three.js), where all four can import it.
 *
 * ── WHAT A ROOM DESIGN IS, AND IS NOT ──────────────────────────────────────
 * It is the ROOM: where the walls are, what stands on the floor, where people
 * sit. It is NOT what the session puts in it — the session's diorama, the 3D
 * creations, the stations — because those are read live off the board by the
 * room surface, exactly as `world.ts` explains for `objectId`. A design that
 * stored "the game stands here" would be a second, staler answer to which
 * objects exist. So a design is furniture, and only furniture.
 *
 * ── WHY SEATS ARE DERIVED, NOT STORED ──────────────────────────────────────
 * A chair is where somebody sits. Storing a seat list beside the chairs would
 * be the same fact twice, and the first drag that moved a chair without its
 * seat would put a person in mid-air. `roomDesignSeats` reads the seats OFF the
 * furniture that carries them; a design with nothing to sit on (tables alone,
 * say) says so with an empty list, and the room falls
 * back to the ring it has always drawn.
 *
 * ── WHY A PRESET IS A FUNCTION AND THE LAYOUT ID IS KEPT ──────────────────
 * `ROOM_LAYOUT_PRESETS` are the rooms a person starts from — a standup circle,
 * a boardroom, an office kitchen, cubicles on an open floor. Each is BUILT, so
 * two calls never share a furniture array, and the id it was built from stays
 * on the design so a card can say "Boardroom" after the tenth piece was moved.
 * A design with `layout: 'custom'` was never a preset, or stopped being one.
 *
 * Every mutation is TOTAL, the rule `world.ts` and `website.ts` state: an
 * unknown furniture id returns the design unchanged rather than throwing.
 *
 * Units are metres and radians, matching `CanvasWorldTransform` and
 * `CanvasPresenceSpatial`, so nothing converts anything. Three.js yaw 0 faces
 * −Z: a chair with `yaw: 0` seats a person looking toward −Z.
 */

import { nextKindId } from './nextKindId.js';
import {
  ROOM_FURNITURE_SPECS, ROOM_LAYOUT_CUSTOM, roomFurnitureModel, roomPieceFootprint, roomSafeUrl,
  type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind, type RoomFurnitureModel,
} from './roomDocument.js';
import { roomPieceFamily, roomPieceWorldTransform, roomPointInto } from './roomStructure.js';

export * from './roomDocument.js';
export * from './roomLayouts.js';
export * from './roomReadings.js';
export * from './roomStructure.js';
export * from './roomStructureTypes.js';

/** Any edit to the furniture makes the design its own — the preset it began from
 *  is remembered as history, not claimed as identity. */
function customised(design: CanvasRoomDesign, furniture: readonly RoomFurniture[]): CanvasRoomDesign {
  return { ...design, layout: ROOM_LAYOUT_CUSTOM, furniture };
}

/**
 * Stand a new piece in the room. Wall-mounted kinds are lifted to a reading
 * height so a screen dropped on the floor is not a screen lying on the floor.
 * Returns the new design and the new piece, so a designer can select it.
 */
export function addRoomFurniture(
  design: CanvasRoomDesign,
  opts: {
    kind: RoomFurnitureKind;
    position?: [number, number, number];
    yaw?: number;
    scale?: [number, number, number];
    color?: string;
    imageUrl?: string;
    model?: RoomFurnitureModel;
  },
): { design: CanvasRoomDesign; furniture: RoomFurniture } {
  const spec = ROOM_FURNITURE_SPECS[opts.kind];
  const position = opts.position ?? [0, 0, 0];
  const imageUrl = spec.takesImage ? roomSafeUrl(opts.imageUrl) : undefined;
  const model = spec.takesModel ? roomFurnitureModel(opts.model) : undefined;
  const furniture: RoomFurniture = {
    id: nextKindId(design.furniture, opts.kind),
    kind: opts.kind,
    position: spec.wallMounted && position[1] === 0 ? [position[0], 1.4, position[2]] : position,
    yaw: opts.yaw ?? 0,
    scale: opts.scale ?? [1, 1, 1],
    // Spread, not assigned, so a plain piece carries no `color: undefined` key into
    // the jsonb column — see `addProp` in `world.ts` for why that matters.
    ...(opts.color ? { color: opts.color } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(model ? { model } : {}),
  };
  return { design: customised(design, [...design.furniture, furniture]), furniture };
}

/** The optional references an edit clears by setting them to nothing: the key goes, it does not stay holding undefined. */
const CLEARABLE = ['color', 'levelId', 'layerId', 'modelId', 'binding'] as const;

/** Edit one piece. What it is nested in is not a field to set: `nestRoomFurniture` checks the parent and keeps the piece in place. */
export function updateRoomFurniture(
  design: CanvasRoomDesign,
  id: string,
  patch: Partial<Omit<RoomFurniture, 'id' | 'kind' | 'parentId'>>,
): CanvasRoomDesign {
  if (!design.furniture.some((item) => item.id === id)) return design;
  return customised(design, design.furniture.map((item) => {
    if (item.id !== id) return item;
    const spec = ROOM_FURNITURE_SPECS[item.kind];
    const next: RoomFurniture = { ...item, ...patch };
    if (item.parentId === undefined) delete next.parentId; else next.parentId = item.parentId;
    // An emptied optional field means "back to the default", and the key must go,
    // not stay holding undefined (see `setPropSurface` in `world.ts`). A picture or a
    // model on a kind that cannot carry one is dropped the same way.
    for (const key of CLEARABLE) if (!next[key]) delete next[key];
    const imageUrl = spec.takesImage ? roomSafeUrl(next.imageUrl) : undefined;
    if (imageUrl) next.imageUrl = imageUrl; else delete next.imageUrl;
    const model = spec.takesModel ? roomFurnitureModel(next.model) : undefined;
    if (model) next.model = model; else delete next.model;
    return next;
  }));
}

/** How far a wall-mounted piece stands off the wall it hangs on. */
const WALL_OFFSET = 0.08;

/**
 * Put a piece down where a drag left it — the ONE placement rule the designer, Brain
 * and a test all use. (x, z) is a point of the room.
 *
 * A floor piece stays inside the walls (its centre clamped so its footprint does
 * not cross one). A wall-mounted piece is never on the floor: it goes onto the
 * NEAREST wall to the point, at the height it already hangs, turned to face into
 * the room — so dragging a screen across the floor slides it from wall to wall.
 * A nested piece stands where it was put: it belongs to its parent, not to the walls.
 */
export function moveRoomFurniture(design: CanvasRoomDesign, id: string, x: number, z: number): CanvasRoomDesign {
  const item = design.furniture.find((candidate) => candidate.id === id);
  if (!item || !Number.isFinite(x) || !Number.isFinite(z)) return design;
  const parent = item.parentId === undefined ? null : roomPieceWorldTransform(design, item.parentId);
  if (parent) {
    const [localX, , localZ] = roomPointInto(parent, [x, 0, z]);
    return updateRoomFurniture(design, id, { position: [localX, item.position[1], localZ] });
  }
  const spec = ROOM_FURNITURE_SPECS[item.kind];
  const footprint = roomPieceFootprint(item);
  const hw = design.floor.width / 2;
  const hd = design.floor.depth / 2;
  const halfW = (footprint[0] * item.scale[0]) / 2;

  if (spec.wallMounted) {
    const walls: Array<{ gap: number; position: [number, number]; yaw: number; along: number }> = [
      { gap: Math.abs(z + hd), position: [x, -hd + WALL_OFFSET], yaw: 0, along: hw },
      { gap: Math.abs(z - hd), position: [x, hd - WALL_OFFSET], yaw: Math.PI, along: hw },
      { gap: Math.abs(x + hw), position: [-hw + WALL_OFFSET, z], yaw: Math.PI / 2, along: hd },
      { gap: Math.abs(x - hw), position: [hw - WALL_OFFSET, z], yaw: -Math.PI / 2, along: hd },
    ];
    const wall = walls.reduce((best, next) => (next.gap < best.gap ? next : best));
    const limit = Math.max(0, wall.along - halfW);
    const [px, pz] = wall.position;
    const alongX = wall.yaw === 0 || wall.yaw === Math.PI;
    return updateRoomFurniture(design, id, {
      position: [
        alongX ? Math.min(limit, Math.max(-limit, px)) : px,
        item.position[1] > 0 ? item.position[1] : 1.4,
        alongX ? pz : Math.min(limit, Math.max(-limit, pz)),
      ],
      yaw: wall.yaw,
    });
  }

  // A turned piece's footprint is its larger half-extent in any direction.
  const reach = Math.max(halfW, (footprint[2] * item.scale[2]) / 2);
  const limitX = Math.max(0, hw - reach);
  const limitZ = Math.max(0, hd - reach);
  return updateRoomFurniture(design, id, {
    position: [Math.min(limitX, Math.max(-limitX, x)), item.position[1], Math.min(limitZ, Math.max(-limitZ, z))],
  });
}

/** One press of a rotate key or button: the designer's and the world's Turn. */
export const ROOM_ROTATE_STEP = Math.PI / 12;

/**
 * Turn a piece about Y by `delta` radians — the ONE turn rule the designer and the world use. A wall-mounted piece faces
 * into the room from its wall (`moveRoomFurniture` sets that), so it never turns.
 */
export function turnRoomFurniture(design: CanvasRoomDesign, id: string, delta: number): CanvasRoomDesign {
  const item = design.furniture.find((candidate) => candidate.id === id);
  if (!item || !Number.isFinite(delta) || ROOM_FURNITURE_SPECS[item.kind].wallMounted) return design;
  return updateRoomFurniture(design, id, { yaw: item.yaw + delta });
}

/** Take a piece out of the room, with everything nested in it. */
export function removeRoomFurniture(design: CanvasRoomDesign, id: string): CanvasRoomDesign {
  if (!design.furniture.some((item) => item.id === id)) return design;
  const family = roomPieceFamily(design, id);
  return customised(design, design.furniture.filter((item) => !family.has(item.id)));
}

export function updateRoomFloor(design: CanvasRoomDesign, patch: Partial<CanvasRoomDesign['floor']>): CanvasRoomDesign {
  const floor = { ...design.floor, ...patch };
  if ('color' in patch && !patch.color) delete floor.color;
  return { ...design, floor };
}

export function updateRoomWall(design: CanvasRoomDesign, patch: Partial<CanvasRoomDesign['wall']>): CanvasRoomDesign {
  const wall = { ...design.wall, ...patch };
  if ('color' in patch && !patch.color) delete wall.color;
  return { ...design, wall };
}

export function setRoomSky(design: CanvasRoomDesign, sky: string | null): CanvasRoomDesign {
  if (!sky) { const { sky: _dropped, ...bare } = design; return bare; }
  return { ...design, sky };
}
