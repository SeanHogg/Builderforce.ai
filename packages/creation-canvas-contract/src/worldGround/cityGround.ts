/**
 * The ground kept for the code city and for what is laid out beside it: the city's quarters, the plots of districts not on the map,
 * and the row of lots for what is missing. All of it is fixed ground (`islandGround.ts`), the same for a small city and a large one:
 * laid out from the city's own edges it would reach the HQ, a town or the sea. Design units. Pure.
 */

import type { SessionAreaRect } from '../sessionArea.js';
import { TOWN_IDS, TOWN_SITES, townSize } from './townSites.js';

/** The sizes the city is built by, also where it is drawn (`WORLD_GEOMETRY`, agent-world). */
export const CITY_GEOMETRY = {
  plazaRadius: 10.5,
  districtColumns: 2,
  buildingPitch: 7,
  districtPadding: 2.4,
  footprint: 3.6,
} as const;

/** The first two rows flank the plaza even before any code is mapped (mockup DISTRICTS). */
export const DISTRICT_GRID = { side: 25, firstZ: -8, pitch: 23 } as const;

/** Half a district of the usual size, with the ground kept round it. */
const USUAL_HALF = (CITY_GEOMETRY.buildingPitch * CITY_GEOMETRY.districtColumns) / 2 + CITY_GEOMETRY.districtPadding;
/** The rows of districts on each side of the HQ (mockup DISTRICTS: two pairs). The towns stand close in front of them. */
const ROWS = 2;

const SIDE = { y: DISTRICT_GRID.firstZ - USUAL_HALF, w: USUAL_HALF * 2, h: (ROWS - 1) * DISTRICT_GRID.pitch + USUAL_HALF * 2 } as const;

export const CITY_QUARTERS: Readonly<Record<'west' | 'east' | 'north', Readonly<SessionAreaRect>>> = {
  west: { x: -DISTRICT_GRID.side - USUAL_HALF, ...SIDE },
  east: { x: DISTRICT_GRID.side - USUAL_HALF, ...SIDE },
  /** Behind the north yard: empty until a city needs it. */
  north: { x: -50, y: -106, w: 100, h: 50 },
};

/** Ground kept between two neighbours beside the city, and to the towns. */
const GAP = 1;

/** The design's far-district plot (16.4 square, M:2752) and how many it lays out. */
export const FAR_SIZE = 16.4;
export const MAX_FAR = 4;
/** From one plot to the next. */
export const FAR_PITCH = FAR_SIZE + GAP;

const townsWest = Math.min(...TOWN_IDS.map((id) => TOWN_SITES[id].x - townSize(TOWN_SITES[id]).width / 2));

/** The plots' column: west of the towns, level with the city. East of it stand the towns, and past them the open land. */
export const FAR_COLUMN: SessionAreaRect = { x: townsWest - GAP - FAR_SIZE, y: CITY_QUARTERS.west.y, w: FAR_SIZE, h: MAX_FAR * FAR_PITCH - GAP };

/** The widest lot: a building's footprint. */
export const LOT_FOOT = CITY_GEOMETRY.footprint;
/** Between a lot and the edge of its row, in front and behind. */
const LOT_EDGE = 0.6;

const { west, east } = CITY_QUARTERS;
const ROW = { y: west.y + west.h, h: LOT_FOOT + LOT_EDGE * 2 };
const westEnd = west.x + west.w, measure = TOWN_SITES.measure;

/** In front of the city's west half, level with the lots: the knowledge base (mockup KNOWLEDGE, -25, 25). */
export const CITY_YARD: SessionAreaRect = { x: -29.2, w: 6, ...ROW };

const yardEnd = CITY_YARD.x + CITY_YARD.w;

/** The row of lots along the city's front edge, in two stretches: the kiosks stand between them, Measure Town east of them. */
export const LOT_ROW: Readonly<Record<'west' | 'east', SessionAreaRect>> = {
  west: { x: yardEnd, w: westEnd - yardEnd, ...ROW },
  east: { x: east.x, w: measure.x - townSize(measure).width / 2 - GAP - east.x, ...ROW },
};
