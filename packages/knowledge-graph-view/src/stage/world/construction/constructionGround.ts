/**
 * The ground kept for what a site lays out beside its city: the plots of districts not on the map, and the row of lots for what is
 * missing. Both are fixed ground (`worldTerrain.ts`), the same for a small city and a large one: laid out from the city's own edges
 * they stood on the HQ when it was small, and on My account, Measure Town or the sea when it was not. Design units. Pure.
 */

import { WORLD_GEOMETRY } from '@builderforce/agent-world/placement';
import { CITY_QUARTERS } from '../../../compute/tasks/placement/cityPlan';
import type { GroundRect } from '../terrain/worldTerrain';
import { TOWN_IDS, TOWN_SITES, townSize } from '../terrain/townSites';

/** Ground kept between two neighbours here, and to the towns. */
const GAP = 1;

/** The design's far-district plot (16.4 square, M:2752) and how many it lays out. */
export const FAR_SIZE = 16.4;
export const MAX_FAR = 4;
/** From one plot to the next. */
export const FAR_PITCH = FAR_SIZE + GAP;

const townsWest = Math.min(...TOWN_IDS.map((id) => TOWN_SITES[id].x - townSize(TOWN_SITES[id]).width / 2));

/** The plots' column: west of the towns, level with the city. East of it are the yard, two towns, the sea and the first sessions. */
export const FAR_COLUMN: GroundRect = { x: townsWest - GAP - FAR_SIZE, y: CITY_QUARTERS.west.y, w: FAR_SIZE, h: MAX_FAR * FAR_PITCH - GAP };

/** The widest lot: a building's footprint. */
export const LOT_FOOT = WORLD_GEOMETRY.footprint;
/** Between a lot and the edge of its row, in front and behind. */
const LOT_EDGE = 0.6;

const { west, east } = CITY_QUARTERS;
const IDEA = TOWN_SITES.idea, ideaHalf = townSize(IDEA).width / 2 + GAP;
const ROW = { y: west.y + west.h, h: LOT_FOOT + LOT_EDGE * 2 };

/** The row of lots along the city's front edge, in two stretches: Idea Town stands between them. */
export const LOT_ROW: Readonly<Record<'west' | 'east', GroundRect>> = {
    west: { x: west.x, w: IDEA.x - ideaHalf - west.x, ...ROW },
    east: { x: IDEA.x + ideaHalf, w: east.x + east.w - IDEA.x - ideaHalf, ...ROW },
};
