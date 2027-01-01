/**
 * WHAT EACH KIND OF FURNITURE LOOKS LIKE, as data: the simple solids it is made of, and what each is painted with. The room draws
 * them (`RoomFurnitureMesh`) and the twin exporter writes them (`models/twin`), so an exported desk is the desk on the screen. Adding
 * a kind is one entry in `ROOM_FURNITURE_SPECS` (what it MEANS: seats, rests, solid) and one shape here. No React, no three.
 *
 * Every shape is built from the piece's own dimensions (footprint × scale), so a stretched table is a longer table rather than a
 * thicker one. Local frame: the piece stands on y = 0 and faces −Z, so a chair's back is on +Z and a person sat on it looks toward
 * −Z. A wall-mounted piece is the exception: its origin is its CENTRE (it hangs at a height) and its picture faces +Z, into the room
 * from the wall behind it.
 */

import { ROOM_FURNITURE_SPECS, roomPieceFootprint, type RoomFurniture, type RoomFurnitureKind } from '@builderforce/creation-canvas-contract';
import { METAL_SURFACE, WORLD_SURFACE } from '../kit/surface';
import { FURNITURE_ROLE } from './furnitureRole';
import type { RoomPalette } from './roomSeating';

export interface FurnitureDims { w: number; h: number; d: number }

type Solid =
  | { shape: 'box'; size: [number, number, number] }
  | { shape: 'cylinder'; radii: [top: number, bottom: number]; height: number; sides: number }
  /** Open underneath: a lampshade. */
  | { shape: 'cone'; radius: number; height: number; sides: number }
  | { shape: 'sphere'; radius: number };

export type FurniturePart = Solid & {
  at: [number, number, number];
  paint: 'body' | 'trim';
  /** What it does with light; both unless it says otherwise. */
  shadow?: 'casts' | 'receives' | 'none';
  /** How much of its own colour it gives off. */
  glow?: number;
};

type Shape = (dims: FurnitureDims) => FurniturePart[];

const box = (paint: FurniturePart['paint'], size: [number, number, number], at: [number, number, number]): FurniturePart => ({ shape: 'box', size, at, paint });

const legs = ({ w, d, h }: FurnitureDims, inset = 0.06, thick = 0.05): FurniturePart[] => {
  const x = w / 2 - inset;
  const z = d / 2 - inset;
  return ([[-x, -z], [x, -z], [-x, z], [x, z]] as const).map(([lx, lz]) => box('trim', [thick, h, thick], [lx, h / 2, lz]));
};

const TOP = 0.06;

/** A table top on four legs. */
const table = ({ w, h, d }: FurnitureDims, inset?: number, thick?: number): FurniturePart[] =>
  [box('body', [w, TOP, d], [0, h - TOP / 2, 0]), ...legs({ w, d, h: h - TOP }, inset, thick)];

/** A board's frame; its face is a picture or a colour (`furnitureFace`). */
const board: Shape = ({ w, h, d }) => [box('trim', [w + 0.06, h + 0.06, Math.max(0.02, d)], [0, 0, 0])];

const SHAPES: Readonly<Record<RoomFurnitureKind, Shape>> = {
  tableRound: ({ w, h }) => [
    { shape: 'cylinder', radii: [w / 2, w / 2], height: TOP, sides: 40, at: [0, h - TOP / 2, 0], paint: 'body' },
    { shape: 'cylinder', radii: [0.22, 0.34], height: h - TOP, sides: 20, at: [0, (h - TOP) / 2, 0], paint: 'trim', shadow: 'casts' },
  ],
  tableLong: (dims) => table(dims, 0.3, 0.09),
  desk: (dims) => table(dims),
  counter: ({ w, h, d }) => [box('body', [w, h - TOP, d * 0.94], [0, (h - TOP) / 2, 0]), box('trim', [w, TOP, d], [0, h - TOP / 2, 0])],
  chair: ({ w, h, d }) => {
    const seat = h * 0.5;
    return [
      box('body', [w, 0.06, d], [0, seat, 0]),
      box('body', [w, h - seat, 0.06], [0, seat + (h - seat) / 2, d / 2 - 0.03]),
      ...legs({ w, d, h: seat }, undefined, 0.04),
    ];
  },
  stool: ({ w, h }) => [
    { shape: 'cylinder', radii: [w / 2, w / 2], height: 0.06, sides: 24, at: [0, h - 0.03, 0], paint: 'body', shadow: 'casts' },
    { shape: 'cylinder', radii: [0.04, 0.12], height: h - 0.06, sides: 12, at: [0, (h - 0.06) / 2, 0], paint: 'trim', shadow: 'casts' },
  ],
  sofa: ({ w, h, d }) => {
    const base = h * 0.52;
    const arm = base + 0.14;
    return [
      box('body', [w, base, d], [0, base / 2, 0]),
      box('body', [w, h - base, 0.22], [0, base + (h - base) / 2, d / 2 - 0.11]),
      box('body', [0.18, arm, d], [-w / 2 + 0.09, arm / 2, 0]),
      box('body', [0.18, arm, d], [w / 2 - 0.09, arm / 2, 0]),
    ];
  },
  partition: ({ w, h, d }) => [box('body', [w, h, d], [0, h / 2, 0])],
  shelf: ({ w, h, d }) => [
    box('body', [0.04, h, d], [-w / 2 + 0.02, h / 2, 0]),
    box('body', [0.04, h, d], [w / 2 - 0.02, h / 2, 0]),
    ...[0.02, 0.35, 0.68, 0.98].map((f) => box('body', [w, 0.03, d], [0, h * f, 0])),
  ],
  fridge: ({ w, h, d }) => [box('body', [w, h, d], [0, h / 2, 0]), box('trim', [0.03, h * 0.3, 0.03], [w / 2 - 0.1, h * 0.62, -d / 2 - 0.02])],
  plant: ({ w, h }) => [
    { shape: 'cylinder', radii: [w * 0.38, w * 0.28], height: 0.36, sides: 16, at: [0, 0.18, 0], paint: 'trim', shadow: 'casts' },
    { shape: 'sphere', radius: Math.max(w / 2, (h - 0.36) / 2), at: [0, 0.36 + (h - 0.36) / 2, 0], paint: 'body', shadow: 'casts' },
  ],
  lamp: ({ w, h }) => [
    { shape: 'cylinder', radii: [w / 2, w / 2], height: 0.04, sides: 16, at: [0, 0.02, 0], paint: 'trim', shadow: 'none' },
    { shape: 'cylinder', radii: [0.02, 0.02], height: h, sides: 8, at: [0, h / 2, 0], paint: 'trim', shadow: 'none' },
    { shape: 'cone', radius: w / 2, height: 0.26, sides: 16, at: [0, h - 0.12, 0], paint: 'body', shadow: 'none', glow: 0.6 },
  ],
  rug: ({ w, h, d }) => [{ ...box('body', [w, h, d], [0, h / 2 + 0.004, 0]), shadow: 'receives' }],
  whiteboard: board,
  screen: board,
  poster: board,
  // What stands in for an uploaded model that is not on the screen: still loading, or not readable.
  model: ({ w, h, d }) => [box('body', [w, h, d], [0, h / 2, 0])],
};

/** The solids a kind is made of at these dimensions. */
export const furnitureParts = (kind: RoomFurnitureKind, dims: FurnitureDims): FurniturePart[] => SHAPES[kind](dims);

/** How much of its own colour a screen gives off with no picture on it (M:1660). */
const SCREEN_GLOW = 0.35;

/** The face a wall-mounted piece shows in front of its frame: how far forward, and its glow. Null for a piece that has none. */
export function furnitureFace(kind: RoomFurnitureKind, dims: FurnitureDims): { offset: number; glow?: number } | null {
  if (!ROOM_FURNITURE_SPECS[kind].wallMounted) return null;
  return { offset: dims.d / 2 + 0.004, ...(kind === 'screen' ? { glow: SCREEN_GLOW } : {}) };
}

/** The dimensions a piece is drawn at, which its collider matches. */
export function furnitureDims(item: Pick<RoomFurniture, 'kind' | 'scale' | 'model'>): FurnitureDims {
  const [w, h, d] = roomPieceFootprint(item);
  return { w: w * item.scale[0], h: h * item.scale[1], d: d * item.scale[2] };
}

/** One material: its colour and the stage's finish (`WORLD_SURFACE`, or bare metal). */
export interface FurniturePaint { color: string; roughness: number; metalness: number }

/** The stage's matte finish in `color` (the mockup's `mat(color)`). */
const matte = (color: string): FurniturePaint => ({ color, ...WORLD_SURFACE });

/** A piece's second material where it is not the bare metal of its legs, post, handle or frame. */
const TRIM_ROLE: Partial<Record<RoomFurnitureKind, 'worktop' | 'pot' | 'bezel'>> = { counter: 'worktop', plant: 'pot', screen: 'bezel' };

/** What a piece is painted with: its own colour, its kind's, or the room's for that kind of thing. */
export function furniturePaints(item: Pick<RoomFurniture, 'kind' | 'color'>, palette: RoomPalette): Record<FurniturePart['paint'], FurniturePaint> {
  const trim = TRIM_ROLE[item.kind];
  return {
    body: matte(item.color ?? ROOM_FURNITURE_SPECS[item.kind].color ?? palette[FURNITURE_ROLE[item.kind]]),
    trim: trim ? matte(palette[trim]) : { color: palette.metal, ...METAL_SURFACE },
  };
}
