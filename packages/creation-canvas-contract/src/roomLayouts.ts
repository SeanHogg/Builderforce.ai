/** The rooms a person starts from: the preset layouts of a room design (`roomDesign.ts`), each built fresh on every call. */

import {
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION, ROOM_FURNITURE_SPECS,
  type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind,
} from './roomDocument.js';

export const ROOM_LAYOUT_IDS = ['standup', 'boardroom', 'kitchen', 'openPlan'] as const;
export type RoomLayoutId = (typeof ROOM_LAYOUT_IDS)[number];

/**
 * THE STANDUP ROOM — the room every session meets in before anybody designs one: the Agent World
 * design's `presetDesign('standup')` (`.builderforce/design/agent-world.src.html` M:1465, M:1470-1474),
 * an open plaza room with walls you see over, furnished round a table.
 *
 * `roomSeating.ts` in `@builderforce/stage3d` reads its table, floor and back wall from these
 * numbers. Declared HERE so the frontend's constants and the default preset are one set of
 * numbers rather than two that a test keeps honest.
 */
export const STANDUP_ROOM = {
  floorWidth: 12,
  floorDepth: 9,
  /** The reader's lowest wall: every side reads from outside. */
  wallHeight: 2.4,
  /** The design's round table (M:1653). */
  tableRadius: 1.15,
  tableHeight: 0.74,
  /** Six chairs on this ring round the table, the first turned by `chairTurn` (M:1465). */
  chairs: 6,
  chairRing: 1.9,
  chairTurn: 0.3,
  /** A wall piece hangs this far in front of the back wall, as the other presets hang theirs. */
  onBackWall: 0.1,
} as const;

function piece(
  id: string,
  kind: RoomFurnitureKind,
  x: number,
  z: number,
  yaw = 0,
  extra: Partial<Pick<RoomFurniture, 'scale' | 'color' | 'position'>> = {},
): RoomFurniture {
  return { id, kind, position: extra.position ?? [x, 0, z], yaw, scale: extra.scale ?? [1, 1, 1], ...(extra.color ? { color: extra.color } : {}) };
}

/** A piece's scale for the design's size (w, h, d metres) over its kind's footprint. */
function sizedTo(kind: RoomFurnitureKind, w: number, h: number, d: number): [number, number, number] {
  const [fw, fh, fd] = ROOM_FURNITURE_SPECS[kind].footprint;
  return [w / fw, h / fh, d / fd];
}

/** The design's stand-up room (M:1465), in its order and with its ids. */
function standupRoom(): CanvasRoomDesign {
  const { floorWidth, floorDepth, wallHeight, tableRadius, tableHeight, chairs, chairRing, chairTurn, onBackWall } = STANDUP_ROOM;
  const diameter = tableRadius * 2;
  const back = -floorDepth / 2 + onBackWall;
  const ring = Array.from({ length: chairs }, (_, i): RoomFurniture => {
    // Each chair turned to face the table (a chair faces its −Z).
    const a = (i / chairs) * Math.PI * 2 + chairTurn;
    return piece(`chair-${i + 1}`, 'chair', Math.sin(a) * chairRing, Math.cos(a) * chairRing, a);
  });
  return {
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: 'standup',
    floor: { width: floorWidth, depth: floorDepth },
    wall: { height: wallHeight },
    furniture: [
      piece('rug-1', 'rug', 0, 0, 0, { scale: sizedTo('rug', 3.4, ROOM_FURNITURE_SPECS.rug.footprint[1], 2.4) }),
      piece('tableRound-1', 'tableRound', 0, 0, 0, { scale: sizedTo('tableRound', diameter, tableHeight, diameter) }),
      ...ring,
      // The board wall: a whiteboard and a screen on the back wall, at the design's heights (M:1659-1660).
      piece('whiteboard-1', 'whiteboard', 2.6, back, 0, { position: [2.6, 1.45, back] }),
      piece('screen-1', 'screen', -2.6, back, 0, { position: [-2.6, 1.6, back] }),
      piece('fridge-1', 'fridge', 5.3, -3.7),
      piece('counter-1', 'counter', 3.6, -3.85),
      piece('plant-1', 'plant', -5.4, -3.9),
      piece('sofa-1', 'sofa', -4.4, 2.4, -Math.PI / 2),
      piece('lamp-1', 'lamp', -5.4, 3.8),
    ],
  };
}

function boardroom(): CanvasRoomDesign {
  const width = 14;
  const depth = 10.4;
  const chairs: RoomFurniture[] = [];
  for (let i = 0; i < 5; i += 1) {
    const x = (i - 2) * 1.1;
    // The near side faces −Z (toward the table); the far side turns round.
    chairs.push(piece(`chair-${i + 1}`, 'chair', x, 1.25, 0));
    chairs.push(piece(`chair-${i + 6}`, 'chair', x, -1.25, Math.PI));
  }
  return {
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: 'boardroom',
    floor: { width, depth },
    wall: { height: 4.2 },
    furniture: [
      piece('tableLong-1', 'tableLong', 0, 0),
      ...chairs,
      piece('screen-1', 'screen', 0, -depth / 2 + 0.1, 0, { position: [0, 1.5, -depth / 2 + 0.1] }),
      piece('whiteboard-1', 'whiteboard', -width / 2 + 0.1, 0, Math.PI / 2, { position: [-width / 2 + 0.1, 1.4, 0] }),
      piece('plant-1', 'plant', width / 2 - 0.7, -depth / 2 + 0.7),
      piece('plant-2', 'plant', -width / 2 + 0.7, -depth / 2 + 0.7),
    ],
  };
}

function kitchen(): CanvasRoomDesign {
  const width = 12;
  const depth = 10;
  const back = -depth / 2;
  return {
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: 'kitchen',
    floor: { width, depth },
    wall: { height: 3.6 },
    furniture: [
      piece('counter-1', 'counter', -1.6, back + 0.4, 0, { scale: [1.6, 1, 1] }),
      piece('fridge-1', 'fridge', 1.4, back + 0.42),
      piece('shelf-1', 'shelf', -1.6, back + 0.2, 0, { position: [-1.6, 1.3, back + 0.2], scale: [2.2, 0.5, 0.6] }),
      // The island, with a stool on each long side and one at each end.
      piece('counter-2', 'counter', 0, 0.6, 0, { scale: [1, 1, 1.4] }),
      piece('stool-1', 'stool', -0.7, 1.45, 0),
      piece('stool-2', 'stool', 0.7, 1.45, 0),
      piece('stool-3', 'stool', -0.7, -0.25, Math.PI),
      piece('stool-4', 'stool', 0.7, -0.25, Math.PI),
      piece('stool-5', 'stool', 1.85, 0.6, -Math.PI / 2),
      piece('stool-6', 'stool', -1.85, 0.6, Math.PI / 2),
      // The corner people actually talk in.
      piece('sofa-1', 'sofa', width / 2 - 1.2, 2.4, -Math.PI / 2),
      piece('rug-1', 'rug', width / 2 - 2.6, 2.4, Math.PI / 2),
      piece('plant-1', 'plant', -width / 2 + 0.7, depth / 2 - 0.9),
      piece('lamp-1', 'lamp', width / 2 - 0.6, depth / 2 - 0.7),
    ],
  };
}

function openPlan(): CanvasRoomDesign {
  const width = 20;
  const depth = 16;
  const furniture: RoomFurniture[] = [];
  let n = 0;
  // Three rows of three pods: a desk, a chair behind it, a partition in front.
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      n += 1;
      const x = (col - 1) * 5.2;
      const z = (row - 1) * 4.2 + 0.6;
      furniture.push(piece(`desk-${n}`, 'desk', x, z));
      furniture.push(piece(`chair-${n}`, 'chair', x, z + 0.75, 0));
      furniture.push(piece(`partition-${n}`, 'partition', x, z - 0.55));
      furniture.push(piece(`partition-${n + 9}`, 'partition', x - 0.95, z + 0.1, Math.PI / 2, { scale: [0.8, 1, 1] }));
    }
  }
  furniture.push(piece('whiteboard-1', 'whiteboard', 0, -depth / 2 + 0.1, 0, { position: [0, 1.4, -depth / 2 + 0.1], scale: [1.6, 1, 1] }));
  furniture.push(piece('plant-1', 'plant', width / 2 - 0.8, -depth / 2 + 0.8));
  furniture.push(piece('plant-2', 'plant', -width / 2 + 0.8, -depth / 2 + 0.8));
  furniture.push(piece('plant-3', 'plant', width / 2 - 0.8, depth / 2 - 0.8));
  return {
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: 'openPlan',
    floor: { width, depth },
    wall: { height: 3.8 },
    furniture,
  };
}

export interface RoomLayoutPreset {
  id: RoomLayoutId;
  /** A FRESH design every call — never a shared array. */
  build: () => CanvasRoomDesign;
}

/** The rooms a person starts from. Order is the order the designer offers them. */
export const ROOM_LAYOUT_PRESETS: readonly RoomLayoutPreset[] = [
  { id: 'standup', build: standupRoom },
  { id: 'boardroom', build: boardroom },
  { id: 'kitchen', build: kitchen },
  { id: 'openPlan', build: openPlan },
];

export function isRoomLayoutId(value: unknown): value is RoomLayoutId {
  return typeof value === 'string' && (ROOM_LAYOUT_IDS as readonly string[]).includes(value);
}

/** The preset's design, or the standup room for an id nobody declared. */
export function roomLayoutDesign(id: unknown): CanvasRoomDesign {
  const preset = ROOM_LAYOUT_PRESETS.find((candidate) => candidate.id === id) ?? ROOM_LAYOUT_PRESETS[0]!;
  return preset.build();
}

/** The room the session has when nobody has designed one. */
export function defaultCanvasRoomDesign(): CanvasRoomDesign {
  return standupRoom();
}
