/**
 * Where on a workspace's ground an area may stand, asked with the ground locked (`lockGround`): the layout is read from its row and
 * not from the cache, so what always stands there and the sessions are both as the last change left them. The rule is the contract's.
 */
import {
  ISLAND, fixedSites, isPlacedArea, nearestSpotOn, readWorldLayout, refusalOn, sitesAsLaid,
  type AreaGroundRefusal, type FixedSite, type GroundObstacle, type PlacedSessionArea, type SessionArea, type SessionAreaRect,
} from '@builderforce/creation-canvas-contract';
import type { WorldGround } from '../../application/creation/worldSessions';
import type { Tx } from '../database/connection';
import { placedAreas } from './sessionGroundSql';
import { storedWorldLayout } from './WorldLayoutRepository';

/** What always stands on this ground, as the workspace laid it out. */
const sitesOn = async (tx: Tx, ground: WorldGround): Promise<readonly FixedSite[]> =>
  sitesAsLaid(fixedSites(), readWorldLayout(await storedWorldLayout(tx, ground)));

/** Why an area may not stand here, whoever else is on the ground; null when no more than another session can be in its way. */
export async function refusedGround(tx: Tx, ground: WorldGround, area: SessionAreaRect): Promise<AreaGroundRefusal | null> {
  const refusal = refusalOn(ISLAND.facts, area, await sitesOn(tx, ground));
  if (!refusal) return null;
  if (refusal.reason !== 'taken') return { reason: refusal.reason };
  const { id, site } = refusal.by;
  return site ? { reason: 'site', id, site } : null;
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
  const sites = await sitesOn(tx, ground);
  const standing = (await placedAreas(tx, ground, selves)).map((rect, index) => ({ id: `session:${index}`, name: null, rect }));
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
