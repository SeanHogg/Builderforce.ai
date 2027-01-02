/**
 * Where the island's own scenery stands: the design's clusters of pines, the wood between the towns, the palms, rocks, parasols and
 * the pier on the beach, the boats off it, and the small things on the ground. It is the same in every browser, and every piece keeps
 * its name whatever else stands on the World, so a person's change to one stays with it. Design units. Pure.
 */

import { mulberry32 } from '@builderforce/code/hash';
import { shoreDistance } from './coastline';
import { boat, glint, palm, parasol, pebble, pier, pine, rocks, tuft, type ScenerySolid } from './sceneryPieces';
import { meadowLine, southShore } from './shoreBands';
import { fixedSites, type GroundRect } from './worldTerrain';

export interface SceneryPiece {
    /** `pine:12`, `road:make-run:0`. */
    readonly id: string;
    readonly x: number;
    readonly z: number;
    readonly solids: readonly ScenerySolid[];
}

/** A point stands on one of these rectangles, or nearer to it than `room`. */
export const isOn = (x: number, z: number, rects: readonly GroundRect[], room: number): boolean =>
    rects.some(({ x: left, y: top, w, h }) => x > left - room && x < left + w + room && z > top - room && z < top + h + room);

/** What no piece ever stands on: the towns and the city's ground, and the round plaza of the HQ. The yards are open: their places say where they stand. */
const BUILT: readonly GroundRect[] = fixedSites().filter(({ site }) => site === 'town' || site === 'city').map(({ rect }) => rect);
const PLAZA_ROOM = 12;
const isOpen = (x: number, z: number, room: number): boolean => Math.hypot(x, z) > PLAZA_ROOM && !isOn(x, z, BUILT, room);

/** Ground kept between a tree and a wall. */
const TREE_ROOM = 1;

// ---- the pines ----

/** The middles of the clusters round the plaza. */
const CLUSTERS = [[-11, 6], [11, 3], [-13, 18], [13, 12], [12, 22], [-15, 24], [-34, 4], [34, 2], [-4, 18], [6, 15], [-8, 20], [8, -8], [-16, -8], [15, -6]] as const;
const PER_CLUSTER = 5;
/** The wood: it starts behind the meadow's edge, leaves the forecourt and the road to the gate open, and is thinner in the east. */
const WOOD = { tries: 700, west: -62, width: 124, north: 1, depth: 48, edge: 0.35, skipEast: 0.42, skipWest: 0.08 } as const;
const isForecourt = (x: number, z: number): boolean => z < 29 && Math.abs(x) < 36;
const isGateRoad = (x: number): boolean => Math.abs(x - 1) < 1.9;

const PINE_SEED = 771;

function pines(): SceneryPiece[] {
    const random = mulberry32(PINE_SEED), pieces: SceneryPiece[] = [];
    const plant = (x: number, z: number, size: number) => {
        // A tree is made before it is asked whether it fits, so the trees after it stay the same ones.
        const solids = pine(x, z, size, random);
        if (isOpen(x, z, TREE_ROOM)) pieces.push({ id: `pine:${pieces.length}`, x, z, solids });
    };
    for (const [x, z] of CLUSTERS) for (let i = 0; i < PER_CLUSTER; i += 1) plant(x + random() * 3 - 1.5, z + random() * 3 - 1.5, 0.72 + random() * 0.72);
    for (let i = 0; i < WOOD.tries; i += 1) {
        const x = WOOD.west + random() * WOOD.width, z = WOOD.north + random() * WOOD.depth, size = 0.58 + random() * 1.04, skip = random();
        if (isForecourt(x, z) || isGateRoad(x) || z > meadowLine(x) - WOOD.edge || skip < (x > 0 ? WOOD.skipEast : WOOD.skipWest)) continue;
        plant(x, z, size);
    }
    return pieces;
}

// ---- the beach and the sea ----

const PALMS = [[-21, 56, 1.3], [-18, 53, 0.86], [-23, 55, 0.94], [10, 50, 1.2], [12, 51, 0.87], [22, 48, 1.05], [-29, 52, 1.2], [-31, 55, 0.8], [6, 60, 0.78]] as const;
const ROCKS = [[-21, 58], [13, 57], [23, 52], [-32, 61], [-1, 63], [25, 58]] as const;
const PARASOLS = [[-18, 59, 'parasolCoral'], [11, 55, 'parasolRed'], [14, 54, 'parasolBlue']] as const;
const BOATS = [[19, 63], [-27, 66], [3, 68]] as const;
const PIER = [-12, 60] as const;

const ROCK_SEED = 58;

function beach(): SceneryPiece[] {
    const random = mulberry32(ROCK_SEED);
    const all: SceneryPiece[] = [
        ...PALMS.map(([x, z, size], i) => ({ id: `palm:${i}`, x, z, solids: palm(x, z, size) })),
        ...ROCKS.map(([x, z], i) => ({ id: `rocks:${i}`, x, z, solids: rocks(x, z, random) })),
        ...PARASOLS.map(([x, z, tone], i) => ({ id: `parasol:${i}`, x, z, solids: parasol(x, z, tone) })),
        ...BOATS.map(([x, z], i) => ({ id: `boat:${i}`, x, z, solids: boat(x, z) })),
        { id: 'pier:0', x: PIER[0], z: PIER[1], solids: pier(...PIER) },
    ];
    return all.filter(({ x, z }) => isOpen(x, z, TREE_ROOM));
}

// ---- the small things ----

const DETAIL_SEED = 500;
const ON_LAND = { tries: 500, west: -50, width: 100, north: 12, depth: 40, tuftsFrom: 29 } as const;
/** Light on the water: from the shore so far out, and no farther than where the fog begins to close. */
const ON_WATER = { tries: 580, west: -65, width: 130, reach: 21, far: 82.8 } as const;

/** Tufts of grass, pebbles on the sand, light on the water. Nobody takes one of these away, so they have no names. */
function details(): ScenerySolid[] {
    const random = mulberry32(DETAIL_SEED), out: ScenerySolid[] = [];
    for (let i = 0; i < ON_LAND.tries; i += 1) {
        const x = ON_LAND.west + random() * ON_LAND.width, z = ON_LAND.north + random() * ON_LAND.depth, meadow = meadowLine(x);
        if (!isOpen(x, z, 0.5)) continue;
        if (z < meadow) { if (z > ON_LAND.tuftsFrom) out.push(tuft(x, z, random)); } else if (shoreDistance(x, z) > 0) out.push(pebble(x, z));
    }
    for (let i = 0; i < ON_WATER.tries; i += 1) {
        const x = ON_WATER.west + random() * ON_WATER.width, z = southShore(x) + random() * ON_WATER.reach;
        if (z < ON_WATER.far) out.push(glint(x, z, random));
    }
    return out;
}

/** The whole plan, made once: nothing in it ever moves by itself. */
let plan: { readonly pines: readonly SceneryPiece[]; readonly beach: readonly SceneryPiece[]; readonly details: readonly ScenerySolid[] } | null = null;
export const sceneryPlan = () => (plan ??= { pines: pines(), beach: beach(), details: details() });
