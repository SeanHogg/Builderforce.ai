/**
 * WHERE A SESSION STANDS THAT SOMEBODY PLACED. The World draws by it, and the client's own check and the API's answer by it, so what
 * looks free is free and what stands somewhere is in the way there. Pure.
 */

import type { SessionAreaRect } from '../sessionArea.js';
import { refusalOn, type FixedSite, type GroundObstacle } from './groundRule.js';
import { OpenGround, type GroundGrid } from './openGround.js';

/** What says which of two sessions comes first on the ground. */
export interface GroundTurn {
  id: string;
  /** ISO. */
  createdAt: string;
}

/** The older one first, and of two of the same moment always the same one. */
export const olderFirst = (a: GroundTurn, b: GroundTurn): number =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export interface PlacedOnGround<Area extends SessionAreaRect> extends GroundTurn {
  /** As it is stored. */
  area: Area;
  /** Only this device knows it, so it makes room for those the workspace has. */
  onDevice?: boolean | undefined;
}

/**
 * The area each of them stands on, by id. It is the stored one while that ground is open. One whose stored ground is closed now (a town
 * grew over it) stands on the nearest ground that is free of everybody, the older one choosing first. What is stored stays as it is
 * until a person moves it. One that finds no ground is not in the answer. `sites`: what always stands there as the workspace laid it
 * out (`sitesAsLaid`). `taken`: where sessions stand that are not among `placed`.
 *
 * The workspace's sessions are settled first, as if there were no drafts: the API knows of none and answers the same. To a draft, ground
 * one of them stands on is closed.
 */
export function standPlaced<Area extends SessionAreaRect>(
  grid: GroundGrid, placed: readonly PlacedOnGround<Area>[], sites: readonly FixedSite[], taken: readonly SessionAreaRect[] = [],
): Map<string, Area> {
  const shared = settle(grid, placed.filter(({ onDevice }) => !onDevice), sites, taken), drafts = placed.filter(({ onDevice }) => onDevice);
  if (!drafts.length) return shared;
  const standing = [...taken, ...shared.values()].map((rect): GroundObstacle => ({ id: '', name: null, rect }));
  return new Map([...shared, ...settle(grid, drafts, [...sites, ...standing])]);
}

/** One round of that: who is on ground an obstacle closes moves off it, round `taken` too. */
function settle<Area extends SessionAreaRect>(
  grid: GroundGrid, placed: readonly PlacedOnGround<Area>[], obstacles: readonly GroundObstacle[], taken: readonly SessionAreaRect[] = [],
): Map<string, Area> {
  const areas = new Map<string, Area>(), closed: PlacedOnGround<Area>[] = [];
  for (const one of placed) if (refusalOn(grid.facts, one.area, obstacles)) closed.push(one); else areas.set(one.id, one.area);
  if (!closed.length) return areas;
  const ground = new OpenGround(grid, [...obstacles.map(({ rect }) => rect), ...taken, ...areas.values()]);
  for (const { id, area } of closed.sort(olderFirst)) {
    const at = ground.nearest(area, Infinity);
    if (!at) continue;
    const shown = { ...area, ...at };
    ground.take(shown);
    areas.set(id, shown);
  }
  return areas;
}
