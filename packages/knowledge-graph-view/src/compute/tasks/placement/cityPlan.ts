/**
 * Where the code city may stand, and where each of its districts does. The city keeps to its quarters whatever its size, so nothing of
 * it reaches the sea, a town or a session: the quarters are fixed ground (`worldTerrain.ts`), and a city that does not fit in two
 * columns of districts wraps into wider ones, then into the north quarter, and last stands smaller. Design units. Pure.
 */

import { WORLD_GEOMETRY } from '@builderforce/agent-world/placement';

/** The first two rows flank the plaza even before any code is mapped (mockup DISTRICTS). */
export const DISTRICT_GRID = { side: 25, firstZ: -8, pitch: 23 } as const;

const { buildingPitch: PITCH, districtColumns: USUAL_COLUMNS, districtPadding: PADDING } = WORLD_GEOMETRY;
/** Half a district of the usual size, with the ground kept round it. */
const USUAL_HALF = (PITCH * USUAL_COLUMNS) / 2 + PADDING;
/** The usual rows of districts on each side of the HQ. */
const ROWS = 3;

/** A rectangle of the ground, from its north-west corner: `w` runs east, `h` south. */
interface Quarter { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
const TOP = DISTRICT_GRID.firstZ - USUAL_HALF;
const SIDE: Omit<Quarter, 'x'> = { y: TOP, w: USUAL_HALF * 2, h: (ROWS - 1) * DISTRICT_GRID.pitch + USUAL_HALF * 2 };

export const CITY_QUARTERS: Readonly<Record<'west' | 'east' | 'north', Quarter>> = {
    west: { x: -DISTRICT_GRID.side - USUAL_HALF, ...SIDE },
    east: { x: DISTRICT_GRID.side - USUAL_HALF, ...SIDE },
    /** Behind the north yard: empty until a city needs it. */
    north: { x: -50, y: -106, w: 100, h: 50 },
};

export interface DistrictLot { x: number; z: number; /** How many buildings stand side by side. */ columns: number }
/** `scale`: the size everything in the city is drawn at; 1 unless it would not fit. */
export interface CityPlan { scale: number; lots: readonly DistrictLot[] }

const sizeOf = (count: number): number => count * PITCH + PADDING;
const depthOf = (buildings: number, columns: number): number => sizeOf(Math.ceil(buildings / columns));

/** The mockup's city: districts in pairs, one on each side, a row as deep as its deepest. */
function pairedLots(counts: readonly number[]): DistrictLot[] {
    const lots: DistrictLot[] = [];
    let z: number = DISTRICT_GRID.firstZ, previousHalf = 0;
    for (let i = 0; i < counts.length; i += 2) {
        const row = counts.slice(i, i + 2);
        const half = Math.max(...row.map((count) => depthOf(count, USUAL_COLUMNS) / 2));
        if (i) z += Math.max(DISTRICT_GRID.pitch, previousHalf + half + PITCH);
        row.forEach((_, column) => lots.push({ x: (column + i / 2) % 2 ? DISTRICT_GRID.side : -DISTRICT_GRID.side, z, columns: USUAL_COLUMNS }));
        previousHalf = half;
    }
    return lots;
}

const ROUNDING = 1e-6;

function staysInside(lots: readonly DistrictLot[], counts: readonly number[]): boolean {
    return lots.every(({ z, columns }, i) => {
        const half = depthOf(counts[i]!, columns) / 2;
        return z - half >= SIDE.y - ROUNDING && z + half <= SIDE.y + SIDE.h + ROUNDING;
    });
}

/** Ground kept between two districts. */
const STREET = 2;

/** One quarter as it fills: districts stand side by side in rows, each row as deep as its deepest. */
class Filling {
    private across = 0;
    private down = 0;
    private rowDepth = 0;

    constructor(private readonly quarter: Quarter, private readonly scale: number) {}

    /** How far down it is filled. */
    get filled(): number { return this.down + this.rowDepth; }

    /** Ground for one district, as near to square as the quarter allows; null when there is none left. */
    take(buildings: number): DistrictLot | null {
        const { quarter: { x, y, w, h }, scale } = this, street = STREET * scale;
        const most = Math.floor((w / scale - PADDING + ROUNDING) / PITCH);
        if (most < 1) return null;
        const square = Math.min(most, Math.max(USUAL_COLUMNS, Math.ceil(Math.sqrt(buildings))));
        for (const columns of square === most ? [most] : [square, most]) {
            const width = sizeOf(columns) * scale, depth = depthOf(buildings, columns) * scale;
            const sameRow = this.across + width <= w + ROUNDING;
            const across = sameRow ? this.across : 0, down = sameRow ? this.down : this.down + this.rowDepth + street;
            if (down + depth > h + ROUNDING) continue;
            this.rowDepth = sameRow ? Math.max(this.rowDepth, depth) : depth;
            this.across = across + width + street;
            this.down = down;
            return { x: x + across + width / 2, z: y + down + depth / 2, columns };
        }
        return null;
    }
}

function lotsAt(scale: number, counts: readonly number[]): DistrictLot[] | null {
    const west = new Filling(CITY_QUARTERS.west, scale), east = new Filling(CITY_QUARTERS.east, scale), north = new Filling(CITY_QUARTERS.north, scale);
    const lots: DistrictLot[] = [];
    for (const count of counts) {
        const sides = west.filled <= east.filled ? [west, east] : [east, west];
        const lot = sides[0]!.take(count) ?? sides[1]!.take(count) ?? north.take(count);
        if (!lot) return null;
        lots.push(lot);
    }
    return lots;
}

/** Each try is this much smaller than the last. */
const SMALLER = 0.92;

/** Where each district stands, by how many buildings it has. Everything lies inside `CITY_QUARTERS`. */
export function planCity(counts: readonly number[]): CityPlan {
    const paired = pairedLots(counts);
    if (staysInside(paired, counts)) return { scale: 1, lots: paired };
    for (let scale = 1; ; scale *= SMALLER) {
        const lots = lotsAt(scale, counts);
        if (lots) return { scale, lots };
    }
}
