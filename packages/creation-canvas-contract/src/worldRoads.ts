/**
 * THE WAY A ROAD TAKES BETWEEN TWO TOWNS: straight where nothing stands between them, else the shortest way round the corners of what
 * does, on dry land. The same ground gives the same road in every browser. Design units. Pure.
 */

import { middleOf, type SessionAreaRect } from './sessionArea.js';
import type { FixedSite } from './worldGround/groundRule.js';
import { worldThingKind, type WorldThingKind } from './worldLayout.js';

export interface RoadPoint { readonly x: number; readonly z: number }

/** From the middle of a road to what it goes round: half its width, its lamps and a little grass. */
export const ROAD_CLEARANCE = 1.6;
/** Dry land is asked this often along a road. */
const SHORE_STEP = 2;
const ROUNDING = 1e-6;

/** A single kiosk, landmark or building moved about: a road is not laid again for one, and there may be hundreds. */
const SMALL: readonly (WorldThingKind | null)[] = ['kiosk', 'landmark', 'building'];

/** What a road from one town to another goes round: every other town, the HQ and the city's ground as people laid them. */
export const roadBlocks = (sites: readonly FixedSite[], from: string, to: string): SessionAreaRect[] =>
  sites.filter(({ id }) => id !== from && id !== to && !SMALL.includes(worldThingKind(id))).map(({ rect }) => rect);

const grown = ({ x, y, w, h }: SessionAreaRect, by: number): SessionAreaRect => ({ x: x - by, y: y - by, w: w + by * 2, h: h + by * 2 });
const holds = ({ x, y, w, h }: SessionAreaRect, at: RoadPoint): boolean =>
  at.x > x + ROUNDING && at.x < x + w - ROUNDING && at.z > y + ROUNDING && at.z < y + h - ROUNDING;

/** The shares of the way from `a` to `b` between which it is inside a rectangle; null when it only touches it or passes by. */
function inside({ x, y, w, h }: SessionAreaRect, a: RoadPoint, b: RoadPoint): readonly [number, number] | null {
  let enter = 0, leave = 1;
  for (const [at, way, low, high] of [[a.x, b.x - a.x, x, x + w], [a.z, b.z - a.z, y, y + h]] as const) {
    if (Math.abs(way) < ROUNDING) {
      if (at <= low + ROUNDING || at >= high - ROUNDING) return null;
      continue;
    }
    const one = (low - at) / way, other = (high - at) / way;
    enter = Math.max(enter, Math.min(one, other)); leave = Math.min(leave, Math.max(one, other));
  }
  return leave - enter > ROUNDING ? [enter, leave] : null;
}

/**
 * The bends of a road from the edge of one town to the edge of another, its two ends among them. Null when the towns touch or when no
 * dry way goes round `blocks`.
 */
export function roadBetween(
  from: SessionAreaRect, to: SessionAreaRect, blocks: readonly SessionAreaRect[], isDryLand: (x: number, z: number) => boolean,
): readonly RoadPoint[] | null {
  const walls = blocks.map((rect) => grown(rect, ROAD_CLEARANCE));
  const start = middleOf(from), goal = middleOf(to), far = (a: RoadPoint, b: RoadPoint) => Math.hypot(b.x - a.x, b.z - a.z);
  const isOpen = (a: RoadPoint, b: RoadPoint): boolean => {
    if (walls.some((wall) => inside(wall, a, b))) return false;
    const steps = Math.max(1, Math.ceil(far(a, b) / SHORE_STEP));
    for (let i = 0; i <= steps; i += 1) if (!isDryLand(a.x + ((b.x - a.x) * i) / steps, a.z + ((b.z - a.z) * i) / steps)) return false;
    return true;
  };
  const middles = isOpen(start, goal) ? [start, goal] : wayRound(start, goal, [from, to], walls, isOpen, far);
  if (!middles) return null;
  // The road begins and ends where it leaves the towns' own ground.
  const last = middles.length - 1, next = middles[1]!, before = middles[last - 1]!;
  const out = inside(from, start, next)?.[1] ?? 0, back = inside(to, goal, before)?.[1] ?? 0;
  if (last === 1 && out + back >= 1 - ROUNDING) return null;
  const along = (a: RoadPoint, b: RoadPoint, share: number): RoadPoint => ({ x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share });
  return [along(start, next, out), ...middles.slice(1, last), along(goal, before, back)];
}

/** The shortest way over the corners of what stands in between (A*): a straight piece is looked along only when it could be part of it. */
function wayRound(
  start: RoadPoint, goal: RoadPoint, towns: readonly SessionAreaRect[], walls: readonly SessionAreaRect[],
  isOpen: (a: RoadPoint, b: RoadPoint) => boolean, far: (a: RoadPoint, b: RoadPoint) => number,
): RoadPoint[] | null {
  const shut = [...walls, ...towns];
  const corners = walls.flatMap(({ x, y, w, h }): RoadPoint[] => [{ x, z: y }, { x: x + w, z: y }, { x: x + w, z: y + h }, { x, z: y + h }])
    .filter((corner) => !shut.some((rect) => holds(rect, corner)));
  const points = [start, goal, ...corners];
  const gone = points.map((_, i) => (i ? Infinity : 0)), came = points.map(() => -1), done = points.map(() => false);
  for (;;) {
    let at = -1, least = Infinity;
    for (let i = 0; i < points.length; i += 1) {
      const whole = gone[i]! + far(points[i]!, goal);
      if (!done[i] && whole < least) { at = i; least = whole; }
    }
    if (at < 0) return null;
    if (at === 1) break;
    done[at] = true;
    for (let i = 1; i < points.length; i += 1) {
      const length = gone[at]! + far(points[at]!, points[i]!);
      if (!done[i] && length < gone[i]! - ROUNDING && isOpen(points[at]!, points[i]!)) { gone[i] = length; came[i] = at; }
    }
  }
  const way: RoadPoint[] = [];
  for (let i = 1; i >= 0; i = came[i]!) way.unshift(points[i]!);
  return way;
}
