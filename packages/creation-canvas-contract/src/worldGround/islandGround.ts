/**
 * The World's ground as facts: how far it goes, what of it is dry land, and the ground that is always taken. Whatever is laid out
 * on open land (a session's area, the trees) asks here first, and the API refuses a placement by the same facts. Every rectangle is
 * made from the layout that stands on it (`townSites`, the city's quarters, the plaza), never from a second copy of a position.
 * Design units. Pure.
 */

import type { SessionAreaRect } from '../sessionArea.js';
import { CITY_GEOMETRY, CITY_QUARTERS, CITY_YARD, FAR_COLUMN, LOT_ROW } from './cityGround.js';
import { coastRing, shoreDistance } from './coastline.js';
import type { FixedSite } from './groundRule.js';
import { TOWN_IDS, TOWN_SITES, townSize, type TownId } from './townSites.js';

/** Sand nearer the water than this is washed by it. */
export const WET_SAND = 0.7;

export function isDryLand(x: number, z: number): boolean {
  return shoreDistance(x, z) >= WET_SAND;
}

/** Fine enough that no bay or point between two of them matters. */
const BOUND_POINTS = 180;

function coastBounds(): SessionAreaRect {
  const ring = coastRing(0, BOUND_POINTS);
  let west = 0, east = 0, north = 0, south = 0;
  for (let i = 0; i < ring.length; i += 2) {
    west = Math.min(west, ring[i]!); east = Math.max(east, ring[i]!);
    north = Math.min(north, ring[i + 1]!); south = Math.max(south, ring[i + 1]!);
  }
  return { x: west, y: north, w: east - west, h: south - north };
}

/** The rectangle round the whole island. Its corners are sea: ask `isDryLand`. */
export const WORLD_BOUNDS: SessionAreaRect = coastBounds();

const between = (west: number, north: number, east: number, south: number): SessionAreaRect => ({ x: west, y: north, w: east - west, h: south - north });

const PLAZA = CITY_GEOMETRY.plazaRadius;
const CITY_NORTH = CITY_QUARTERS.east.y;
/** The city's two side quarters leave this much free on each side of the HQ, and end this far out. */
const CITY_NEAR = CITY_QUARTERS.east.x;
const CITY_FAR = CITY_NEAR + CITY_QUARTERS.east.w;
/** The kiosks' arcs, the gate and the office in front of the plaza end here. */
const FORECOURT_SOUTH = 31;
/** What stands beyond the city on either side (the gateway, the data tank, the test lab, the workshop). */
const SIDE_YARD = { far: 43.5, westSouth: 1, eastSouth: 6.5 } as const;
/** Behind the HQ: the board's further rows, the launch pad, the docks, the creations and the websites' lots. */
const NORTH_YARD = { west: -46, north: -54, east: 64 } as const;

const TOWN_NAMES: Readonly<Record<TownId, string>> = {
  idea: 'Idea Town', make: 'Make Town', run: 'Run Town', measure: 'Measure Town', reach: 'Reach Town', account: 'My account',
};

const FIXED_SITES: readonly FixedSite[] = [
  ...TOWN_IDS.map((id): FixedSite => {
    const site = TOWN_SITES[id], { width, depth } = townSize(site);
    return { id, name: TOWN_NAMES[id], site: 'town', rect: { x: site.x - width / 2, y: site.z - depth / 2, w: width, h: depth } };
  }),
  { id: 'hq', name: 'HQ', site: 'hq', rect: between(-PLAZA, CITY_NORTH, PLAZA, PLAZA) },
  { id: 'kiosks', name: 'Kiosks', site: 'kiosks', rect: between(-CITY_NEAR, PLAZA, CITY_NEAR, FORECOURT_SOUTH) },
  { id: 'kiosks-west', name: 'Kiosks', site: 'kiosks', rect: between(-CITY_NEAR, CITY_NORTH, -PLAZA, PLAZA) },
  { id: 'kiosks-east', name: 'Kiosks', site: 'kiosks', rect: between(PLAZA, CITY_NORTH, CITY_NEAR, PLAZA) },
  { id: 'city-west', name: 'Code city', site: 'city', rect: CITY_QUARTERS.west },
  { id: 'city-east', name: 'Code city', site: 'city', rect: CITY_QUARTERS.east },
  { id: 'city-north', name: 'Code city', site: 'city', rect: CITY_QUARTERS.north },
  { id: 'yard-west', name: 'West yard', site: 'yard', rect: between(-SIDE_YARD.far, CITY_NORTH, -CITY_FAR, SIDE_YARD.westSouth) },
  { id: 'yard-east', name: 'East yard', site: 'yard', rect: between(CITY_FAR, CITY_NORTH, SIDE_YARD.far, SIDE_YARD.eastSouth) },
  { id: 'yard-north', name: 'North yard', site: 'yard', rect: between(NORTH_YARD.west, NORTH_YARD.north, NORTH_YARD.east, CITY_NORTH) },
  { id: 'yard-south', name: 'South yard', site: 'yard', rect: CITY_YARD },
  { id: 'far-districts', name: 'Districts not on the map', site: 'city', rect: FAR_COLUMN },
  { id: 'lots-west', name: 'Lots for what is missing', site: 'city', rect: LOT_ROW.west },
  { id: 'lots-east', name: 'Lots for what is missing', site: 'city', rect: LOT_ROW.east },
];

/** The ground that is always taken, whether or not its owner is drawn now. No two of them share any. */
export function fixedSites(): readonly FixedSite[] {
  return FIXED_SITES;
}
