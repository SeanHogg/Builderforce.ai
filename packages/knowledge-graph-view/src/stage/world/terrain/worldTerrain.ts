/**
 * The World's ground as facts: how far it goes, what of it is dry land, and the ground that is always taken. Whatever is laid out
 * on open land (a session's area, the trees) asks here first. Every rectangle is made from the layout that stands on it
 * (`townSites`, the city's grid, the plaza), never from a second copy of a position. Design units. Pure.
 */

import { WORLD_GEOMETRY } from '@builderforce/agent-world/placement';
import { DISTRICT_GRID } from '../../../compute/tasks/placement/worldModel';
import { coastRing, shoreDistance } from './coastline';
import { TOWN_IDS, TOWN_SITES, townSize, type TownId } from './townSites';

/** A rectangle of the ground: `x`, `y` is its north-west corner, `w` runs east and `h` runs south (the World's z). */
export interface GroundRect { x: number; y: number; w: number; h: number }

/** Sand nearer the water than this is washed by it. */
export const WET_SAND = 0.7;

export function isDryLand(x: number, z: number): boolean {
    return shoreDistance(x, z) >= WET_SAND;
}

/** Fine enough that no bay or point between two of them matters. */
const BOUND_POINTS = 180;

function coastBounds(): GroundRect {
    const ring = coastRing(0, BOUND_POINTS);
    let west = 0, east = 0, north = 0, south = 0;
    for (let i = 0; i < ring.length; i += 2) {
        west = Math.min(west, ring[i]!); east = Math.max(east, ring[i]!);
        north = Math.min(north, ring[i + 1]!); south = Math.max(south, ring[i + 1]!);
    }
    return { x: west, y: north, w: east - west, h: south - north };
}

/** The rectangle round the whole island. Its corners are sea: ask `isDryLand`. */
export const WORLD_BOUNDS: GroundRect = coastBounds();

const between = (west: number, north: number, east: number, south: number): GroundRect => ({ x: west, y: north, w: east - west, h: south - north });

const PLAZA = WORLD_GEOMETRY.plazaRadius;
/** Half a city district of the usual size. */
const DISTRICT = WORLD_GEOMETRY.buildingPitch * WORLD_GEOMETRY.districtColumns / 2 + WORLD_GEOMETRY.districtPadding;
/** The city is kept this many rows of districts; a larger one goes on towards the sea. */
const CITY_ROWS = 3;
const CITY_NORTH = DISTRICT_GRID.firstZ - DISTRICT;
const CITY_SOUTH = DISTRICT_GRID.firstZ + (CITY_ROWS - 1) * DISTRICT_GRID.pitch + DISTRICT;
/** The city's two columns leave this much free on each side of the HQ, and end this far out. */
const CITY_NEAR = DISTRICT_GRID.side - DISTRICT;
const CITY_FAR = DISTRICT_GRID.side + DISTRICT;
/** The kiosks' arcs, the gate and the office in front of the plaza end here. */
const FORECOURT_SOUTH = 31;
/** What stands beyond the city on either side (the gateway, the data tank, the test lab, the workshop). */
const SIDE_YARD = { far: 43.5, westSouth: 1, eastSouth: 6.5 } as const;
/** Behind the HQ: the board's further rows, the launch pad, the docks, the creations and the websites' lots. */
const NORTH_YARD = { west: -46, north: -54, east: 64 } as const;

const TOWN_NAMES: Readonly<Record<TownId, string>> = {
    idea: 'Idea Town', make: 'Make Town', run: 'Run Town', measure: 'Measure Town', reach: 'Reach Town', account: 'My account',
};

/** What each site is, for code and diagnostics: a person reads the host's own names. */
interface FixedSite { id: string; name: string; rect: GroundRect }

const FIXED_SITES: readonly FixedSite[] = [
    ...TOWN_IDS.map((id): FixedSite => {
        const site = TOWN_SITES[id], { width, depth } = townSize(site);
        return { id, name: TOWN_NAMES[id], rect: { x: site.x - width / 2, y: site.z - depth / 2, w: width, h: depth } };
    }),
    { id: 'hq', name: 'HQ', rect: between(-PLAZA, CITY_NORTH, PLAZA, PLAZA) },
    { id: 'kiosks', name: 'Kiosks', rect: between(-CITY_NEAR, PLAZA, CITY_NEAR, FORECOURT_SOUTH) },
    { id: 'kiosks-west', name: 'Kiosks', rect: between(-CITY_NEAR, CITY_NORTH, -PLAZA, PLAZA) },
    { id: 'kiosks-east', name: 'Kiosks', rect: between(PLAZA, CITY_NORTH, CITY_NEAR, PLAZA) },
    { id: 'city-west', name: 'Code city', rect: between(-CITY_FAR, CITY_NORTH, -CITY_NEAR, CITY_SOUTH) },
    { id: 'city-east', name: 'Code city', rect: between(CITY_NEAR, CITY_NORTH, CITY_FAR, CITY_SOUTH) },
    { id: 'yard-west', name: 'West yard', rect: between(-SIDE_YARD.far, CITY_NORTH, -CITY_FAR, SIDE_YARD.westSouth) },
    { id: 'yard-east', name: 'East yard', rect: between(CITY_FAR, CITY_NORTH, SIDE_YARD.far, SIDE_YARD.eastSouth) },
    { id: 'yard-north', name: 'North yard', rect: between(NORTH_YARD.west, NORTH_YARD.north, NORTH_YARD.east, CITY_NORTH) },
];

/** The ground that is always taken, whether or not its owner is drawn now. No two of them share any. */
export function fixedSites(): readonly { id: string; name: string; rect: GroundRect }[] {
    return FIXED_SITES;
}
