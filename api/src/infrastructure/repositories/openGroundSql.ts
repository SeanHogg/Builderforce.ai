/**
 * Where on a workspace's ground an area may stand, asked with the ground locked (`lockGround`): the layout is read from its row and
 * not from the cache, so what always stands there and the sessions are both as the last change left them. The rule is the contract's, and
 * a session is in the way where the World shows it (`standingOn`), not where it was once stored.
 */
import {
  ISLAND, areasOverlap, isPlacedArea, nearestSpotOn, refusalOn,
  type AreaGroundRefusal, type GroundObstacle, type PlacedSessionArea, type SessionArea, type SessionAreaRect,
} from '@builderforce/creation-canvas-contract';
import type { WorldGround } from '../../application/creation/worldSessions';
import type { Db, Tx } from '../database/connection';
import { placedSessions, standingOn } from './sessionGroundSql';
import { sitesOfLayout, storedWorldLayout } from './worldLayoutSql';

export interface SessionInTheWay { id: string; title: string }
export type GroundInTheWay = { kind: 'notOpen'; why: AreaGroundRefusal } | { kind: 'overlap'; blocking: SessionInTheWay | null };

/**
 * Where these sessions are shown, given their stored areas; one that finds no ground is left out. While all of that ground is open, and
 * it nearly always is, they are shown where they are stored and no other session is read.
 */
export async function shownAreas(
  db: Db, ground: WorldGround, areas: readonly { id: string; area: PlacedSessionArea }[],
): Promise<PlacedSessionArea[]> {
  const asStored = areas.map(({ area }) => area);
  if (asStored.length === 0) return asStored;
  const sites = sitesOfLayout(await storedWorldLayout(db, ground));
  if (asStored.every((area) => !refusalOn(ISLAND.facts, area, sites))) return asStored;
  const asked = new Set(areas.map(({ id }) => id));
  return standingOn(sites, await placedSessions(db, ground)).filter(({ id }) => asked.has(id)).map(({ area }) => area);
}

/**
 * Why an area may not stand here; null when it may. `selves`: the sessions it is for, which are not in their own way. `blocking` names
 * a session only when the person is in it.
 */
export async function groundInTheWay(
  tx: Tx, ground: WorldGround, area: SessionAreaRect, selves: readonly string[], userId: string,
): Promise<GroundInTheWay | null> {
  const sites = sitesOfLayout(await storedWorldLayout(tx, ground)), refusal = refusalOn(ISLAND.facts, area, sites);
  if (refusal && refusal.reason !== 'taken') return { kind: 'notOpen', why: { reason: refusal.reason } };
  if (refusal?.reason === 'taken' && refusal.by.site) return { kind: 'notOpen', why: { reason: 'site', id: refusal.by.id, site: refusal.by.site } };
  const inTheWay = standingOn(sites, await placedSessions(tx, ground, userId), selves).filter((other) => areasOverlap(area, other.area));
  if (inTheWay.length === 0) return null;
  const named = inTheWay.find(({ mine }) => mine);
  return { kind: 'overlap', blocking: named ? { id: named.id, title: named.title } : null };
}

/**
 * Where sessions that come to the ground stand, in the order of `wanted`: each where it wants to be if that is free, else on the
 * nearest free ground of its size. None of them loses its ground to one that has to move. Null: nobody placed it, or no ground of its
 * size is free. `selves`: the sessions themselves, which are not in their own way.
 */
export async function placesFor(
  tx: Tx, ground: WorldGround, wanted: readonly (SessionArea | null)[], selves: readonly string[],
): Promise<(SessionArea | null)[]> {
  if (!wanted.some(isPlacedArea)) return [...wanted];
  const sites = sitesOfLayout(await storedWorldLayout(tx, ground));
  const standing = standingOn(sites, await placedSessions(tx, ground), selves).map(({ id, area: rect }) => ({ id, name: null, rect }));
  const obstacles: GroundObstacle[] = [...sites, ...standing];
  const stand = (area: PlacedSessionArea): PlacedSessionArea => {
    obstacles.push({ id: `coming:${obstacles.length}`, name: null, rect: area });
    return area;
  };
  const moves: number[] = [];
  const places = wanted.map((area, index) => {
    if (!isPlacedArea(area)) return area;
    if (!refusalOn(ISLAND.facts, area, obstacles)) return stand(area);
    moves.push(index);
    return null;
  });
  for (const index of moves) {
    const area = nearestSpotOn(ISLAND, wanted[index] as PlacedSessionArea, obstacles);
    places[index] = area && stand(area);
  }
  return places;
}
