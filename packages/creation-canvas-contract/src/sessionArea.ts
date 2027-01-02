/**
 * Where a session stands in the World: its stored shape, the one reader of a value from outside, and the one test of whether two
 * areas share ground. The API rejects an overlapping write with it and the World's placement rule (`sessionGround.ts`) reads it, so
 * the two can never disagree. Pure.
 */

import type { BoardExtent } from './objectFootprint.js';
import type { SessionMark } from './sessionMarks.js';

/** A rectangle on the World's ground, in its units: `x`, `y` is the corner nearest the far west, `w` runs east and `h` towards the viewer. */
export interface SessionAreaRect { x: number; y: number; w: number; h: number }

/** A session's place on the ground. `hue` is its colour, degrees. */
export interface PlacedSessionArea extends SessionAreaRect { hue: number }

/** `{ off: true }`: a person took the session off the ground; it is still in All sessions. */
export type SessionArea = PlacedSessionArea | { off: true };

/** A new session's ground before anything asks for more, and the least a person can make one. */
export const SESSION_AREA_SIZE = { w: 14, h: 10 } as const;
export const SESSION_AREA_MIN = { w: 6, h: 5 } as const;
/** The most ground one session may be given, either way: well under the island, so that nobody can take all of it. */
export const SESSION_AREA_MAX = 96;
const GROUND_REACH = 2_000;

export const isPlacedArea = (area: SessionArea | null | undefined): area is PlacedSessionArea => area != null && !('off' in area);

/** Areas are stored to a hundredth, and adding two such numbers is not exact: this much shared ground is none. */
export const AREA_SLACK = 0.01;

/** Two areas share ground. Edges that only touch do not. */
export const areasOverlap = (a: SessionAreaRect, b: SessionAreaRect): boolean =>
  a.x < b.x + b.w - AREA_SLACK && b.x < a.x + a.w - AREA_SLACK && a.y < b.y + b.h - AREA_SLACK && b.y < a.y + a.h - AREA_SLACK;

/** The middle of an area. */
export const middleOf = ({ x, y, w, h }: SessionAreaRect): { x: number; z: number } => ({ x: x + w / 2, z: y + h / 2 });

const between = (value: unknown, least: number, most: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most;
/** To a hundredth, as areas are stored: an area read back is the one that was written. */
export const groundSettled = (value: number): number => Math.round(value * 100) / 100 || 0;

/** A stored or sent value as an area; null when it is not one. Nothing but the area's own fields is kept. */
export function readSessionArea(value: unknown): SessionArea | null {
  if (typeof value !== 'object' || value === null) return null;
  const area = value as Record<string, unknown>;
  if (area.off === true) return { off: true };
  const { x, y, w, h, hue } = area;
  if (!between(x, -GROUND_REACH, GROUND_REACH) || !between(y, -GROUND_REACH, GROUND_REACH)) return null;
  if (!between(w, SESSION_AREA_MIN.w, SESSION_AREA_MAX) || !between(h, SESSION_AREA_MIN.h, SESSION_AREA_MAX)) return null;
  if (!between(hue, 0, 360)) return null;
  return { x: groundSettled(x), y: groundSettled(y), w: groundSettled(w), h: groundSettled(h), hue: groundSettled(hue % 360) };
}

/** One of the viewer's sessions as the World lists it. */
export interface WorldSessionRow {
  id: string;
  title: string;
  /** ISO. Sessions never placed are laid out in this order. */
  createdAt: string;
  /** Null: never placed, so the placement rule gives it a spot. */
  worldArea: SessionArea | null;
  objectCount: number;
  /** The box round its objects on the board, px (`boardExtentOf`); null for an empty board. */
  extent: BoardExtent | null;
  /** What stands in it, drawn on its ground while nobody is in it. Absent: nothing that can be drawn. */
  marks?: readonly SessionMark[];
  /** What stands in it is not for this viewer: nothing is drawn, whatever else the client knows of it. */
  marksWithheld?: true;
  /** The board's revision when this was read. Absent from an older API, and from a draft that only a device has. */
  revision?: number;
  /** Its runs that wait for an answer. */
  needsYou: number;
  running: boolean;
  /** The viewer may move and resize it. */
  canEdit: boolean;
}

/** What `GET /api/creation-sessions/world` answers. `taken`: ground that stands under sessions the viewer is not in, without names. */
export interface WorldSessionsResponse { sessions: WorldSessionRow[]; taken: SessionAreaRect[] }
