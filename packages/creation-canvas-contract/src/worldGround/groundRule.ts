/**
 * THE ONE RULE FOR WHETHER AN AREA MAY STAND SOMEWHERE: inside the world's edge, on dry land, and over nothing that is in its way.
 * The World asks it while a session is placed and the API before it stores one, so the two never answer differently. Pure.
 */

import { AREA_SLACK, areasOverlap, type SessionAreaRect } from '../sessionArea.js';

/** What a piece of ground is always taken by, for a person's own words about it. */
export type FixedSiteKind = 'town' | 'hq' | 'kiosks' | 'city' | 'yard';

/** Ground that is always taken. `name` is for code and diagnostics: a person reads the host's own names. */
export interface FixedSite { id: string; name: string; site: FixedSiteKind; rect: SessionAreaRect }

/** Something on the ground an area may not cover. */
export interface GroundObstacle {
  id: string;
  /** Null: someone else's session, which has no name for this person. */
  name: string | null;
  /** What always stands there; absent: a session. */
  site?: FixedSiteKind;
  rect: SessionAreaRect;
}

export type GroundRefusal =
  | { reason: 'water' }
  | { reason: 'edge' }
  | { reason: 'taken'; by: GroundObstacle };

/** Why an area may not stand somewhere whoever else is on the ground: what the API answers (409 `session_area_ground`, in `details`). */
export type AreaGroundRefusal = { reason: 'water' | 'edge' } | { reason: 'site'; id: string; site: FixedSiteKind };

const SITE_KINDS: readonly unknown[] = ['town', 'hq', 'kiosks', 'city', 'yard'] satisfies FixedSiteKind[];

/** That answer as it came over the wire; null when it is not one. */
export function readAreaGroundRefusal(value: unknown): AreaGroundRefusal | null {
  if (typeof value !== 'object' || value === null) return null;
  const { reason, id, site } = value as Record<string, unknown>;
  if (reason === 'water' || reason === 'edge') return { reason };
  return reason === 'site' && typeof id === 'string' && SITE_KINDS.includes(site) ? { reason, id, site: site as FixedSiteKind } : null;
}

/** The API's code for an area that came along with a draft and found no free ground at all. */
export const SESSION_GROUND_FULL = 'session_ground_full';

/** A ground to lay areas on. */
export interface GroundFacts {
  bounds: SessionAreaRect;
  isDryLand(x: number, z: number): boolean;
  /** What always stands there. */
  sites: readonly { rect: SessionAreaRect }[];
}

/** Dry land is asked at most this far apart along an area. */
const SHORE_STEP = 2;

export function isDryArea({ isDryLand }: Pick<GroundFacts, 'isDryLand'>, { x, y, w, h }: SessionAreaRect): boolean {
  const across = Math.max(1, Math.ceil(w / SHORE_STEP)), down = Math.max(1, Math.ceil(h / SHORE_STEP));
  for (let i = 0; i <= across; i += 1) {
    for (let j = 0; j <= down; j += 1) if (!isDryLand(x + (w * i) / across, y + (h * j) / down)) return false;
  }
  return true;
}

/** Whether one rectangle has the whole of the other in it. */
export const areaHolds = (outer: SessionAreaRect, inner: SessionAreaRect): boolean =>
  inner.x >= outer.x - AREA_SLACK && inner.y >= outer.y - AREA_SLACK
  && inner.x + inner.w <= outer.x + outer.w + AREA_SLACK && inner.y + inner.h <= outer.y + outer.h + AREA_SLACK;

/** Why an area may not stand here, and what is in its way; null when it may. */
export function refusalOn(facts: Pick<GroundFacts, 'bounds' | 'isDryLand'>, area: SessionAreaRect, obstacles: readonly GroundObstacle[]): GroundRefusal | null {
  if (!areaHolds(facts.bounds, area)) return { reason: 'edge' };
  if (!isDryArea(facts, area)) return { reason: 'water' };
  const by = obstacles.find(({ rect }) => areasOverlap(area, rect));
  return by ? { reason: 'taken', by } : null;
}
