/**
 * The scenery as it is drawn now: the island's own (`sceneryPlan.ts`) and the roads between the towns with their lamps, without what
 * would stand on a session's ground, beside a place or on a town, and as much of it as the device can draw. Design units. Pure.
 */

import { devicePower, type WorldDevice } from '../worldQuality';
import { lamp, ROAD_WIDTH, roadLength, type ScenerySolid } from './sceneryPieces';
import { isOn, sceneryPlan, type SceneryPiece } from './sceneryPlan';
import { TOWN_ROADS, TOWN_SITES, townSize, type TownId, type TownSite } from './townSites';
import type { GroundRect } from './worldTerrain';

/** `light`: the roads, the beach and a few trees. `off`: bare ground. */
export type SceneryLevel = 'full' | 'light' | 'off';

const LEVEL_OF = { full: 'full', modest: 'light', low: 'off' } as const;

/** How much scenery a device gets. */
export const sceneryLevel = (device: Omit<WorldDevice, 'reducedMotion'>): SceneryLevel => LEVEL_OF[devicePower(device)];

/** A light World has one pine in so many. */
const LIGHT_EVERY = 4;
/** Ground a piece keeps to what it may not stand on. */
const PIECE_ROOM = 0.6;

// ---- the roads and their lamps ----

const ROAD = { lampEvery: 6, lampSide: ROAD_WIDTH / 2 + 0.25, lampScale: 1.6, /** How far it runs in under a town's plate. */ under: 1 } as const;

/** How far from its middle a town's ground ends in the direction (`dx`, `dz`), a unit vector. */
function edgeOf(site: TownSite, dx: number, dz: number): number {
    const { width, depth } = townSize(site);
    return Math.min(width / 2 / Math.max(Math.abs(dx), 1e-6), depth / 2 / Math.max(Math.abs(dz), 1e-6));
}

/** A road is laid in one length per lamp; a length that would cross taken ground is left out with its lamp. */
function road(name: string, from: TownSite, to: TownSite, taken: readonly GroundRect[]): SceneryPiece[] {
    const across = to.x - from.x, along = to.z - from.z, far = Math.hypot(across, along), dx = across / far, dz = along / far;
    const open = far - edgeOf(from, dx, dz) - edgeOf(to, dx, dz);
    if (!(open > 0)) return [];
    const start = edgeOf(from, dx, dz) - ROAD.under, length = open + ROAD.under * 2;
    const at = (run: number) => ({ x: from.x + dx * (start + run), z: from.z + dz * (start + run) });
    const count = Math.max(1, Math.round(length / ROAD.lampEvery)), piece = length / count;
    return Array.from({ length: count }, (_, i) => i).flatMap((i): SceneryPiece[] => {
        const spots = [0, 0.25, 0.5, 0.75, 1].map((share) => at((i + share) * piece));
        if (spots.some((spot) => isOn(spot.x, spot.z, taken, ROAD.lampSide))) return [];
        const { x, z } = at((i + 0.5) * piece), side = i % 2 ? ROAD.lampSide : -ROAD.lampSide;
        return [{ id: `road:${name}:${i}`, x, z, solids: [...roadLength(x, z, piece, Math.atan2(dx, dz)), ...lamp(x + dz * side, z - dx * side, ROAD.lampScale)] }];
    });
}

// ---- all of it ----

const isFree = (solids: readonly ScenerySolid[], rects: readonly GroundRect[]): boolean => !solids.some(({ x, z }) => isOn(x, z, rects, PIECE_ROOM));

export type TownSites = Readonly<Record<TownId, TownSite>>;
/** What stands on the World now. */
export interface SceneryGround {
    /** The ground round each place: nothing grows there. */
    places?: readonly GroundRect[];
    /** Where the towns stand now; absent, where the design has them. */
    towns?: TownSites;
}

const rectOf = (site: TownSite): GroundRect => {
    const { width, depth } = townSize(site);
    return { x: site.x - width / 2, y: site.z - depth / 2, w: width, h: depth };
};

/** The pieces that stand, each with its name. Nothing at all stands on `taken`, the sessions' areas. */
function sceneryPieces(level: SceneryLevel, taken: readonly GroundRect[], { places = [], towns = TOWN_SITES }: SceneryGround): SceneryPiece[] {
    if (level === 'off') return [];
    const plan = sceneryPlan(), clear = [...taken, ...places, ...Object.values(towns).map(rectOf)];
    const trees = level === 'full' ? plan.pines : plan.pines.filter((_, i) => i % LIGHT_EVERY === 0);
    return [
        ...TOWN_ROADS.flatMap(([from, to]) => road(`${from}-${to}`, towns[from], towns[to], taken)),
        ...[...plan.beach, ...trees].filter(({ solids }) => isFree(solids, clear)),
    ];
}

/** Everything on the open ground at this level. All of it leaves `taken` free (the sessions' areas). */
export function sceneryLayout(level: SceneryLevel, taken: readonly GroundRect[] = [], ground: SceneryGround = {}): ScenerySolid[] {
    const pieces = sceneryPieces(level, taken, ground).flatMap(({ solids }) => solids);
    if (level !== 'full') return pieces;
    const clear = [...taken, ...(ground.places ?? [])];
    return [...pieces, ...sceneryPlan().details.filter((solid) => isFree([solid], clear))];
}
