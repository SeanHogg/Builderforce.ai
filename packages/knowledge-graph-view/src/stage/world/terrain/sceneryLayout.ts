/**
 * What grows and stands on the open ground: the pines near the coast, the roads between towns with their lamps, and the pier. The
 * same island has the same trees in every browser. Nothing stands in the sea, on a fixed site or on ground the caller says is taken.
 * Design units. Pure.
 */

import { mulberry32 } from '@builderforce/code/hash';
import type { WorldTone } from '../../../scene/themeTokens';
import type { Solid } from '../solids/InstancedSolids';
import { devicePower, type WorldDevice } from '../worldQuality';
import { shoreDistance } from './coastline';
import { TOWN_ROADS, TOWN_SITES, townSize, type TownSite } from './townSites';
import { WORLD_BOUNDS, fixedSites, isDryLand, type GroundRect } from './worldTerrain';

export type ScenerySolid = Solid<WorldTone>;
/** `light`: the roads and a few trees. `off`: bare ground. */
export type SceneryLevel = 'full' | 'light' | 'off';

const LEVEL_OF = { full: 'full', modest: 'light', low: 'off' } as const;

/** How much scenery a device gets. */
export const sceneryLevel = (device: Omit<WorldDevice, 'reducedMotion'>): SceneryLevel => LEVEL_OF[devicePower(device)];

// ---- the pines ----

const PINES: Readonly<Record<SceneryLevel, number>> = { full: 260, light: 70, off: 0 };
const PINE_SEED = 771;
/** Most spots tried are at sea, inland or taken. */
const TRIES_PER_PINE = 24;
/** Trees stand in a belt along the coast, so the open ground stays open for sessions. */
const TREE_BELT = { from: 8, to: 30 };
const TREE_ROOM = 1.6;

/** A point stands on one of these rectangles, or nearer to it than `room`. */
const isOn = (x: number, z: number, rects: readonly GroundRect[], room: number): boolean =>
    rects.some(({ x: left, y: top, w, h }) => x > left - room && x < left + w + room && z > top - room && z < top + h + room);

function pine(x: number, z: number, size: number): ScenerySolid[] {
    return [
        { shape: 'cyl', x, y: 0, z, w: size * 0.3, h: size * 0.9, d: size * 0.3, tone: 'bark' },
        { shape: 'cone', x, y: size * 0.6, z, w: size * 1.9, h: size * 1.7, d: size * 1.9, tone: 'pine' },
        { shape: 'cone', x, y: size * 1.5, z, w: size * 1.35, h: size * 1.6, d: size * 1.35, tone: 'pine' },
    ];
}

function pines(count: number, taken: readonly GroundRect[]): ScenerySolid[] {
    const random = mulberry32(PINE_SEED), out: ScenerySolid[] = [];
    const { x, y, w, h } = WORLD_BOUNDS;
    for (let tries = count * TRIES_PER_PINE, left = count; tries > 0 && left > 0; tries -= 1) {
        const px = x + random() * w, pz = y + random() * h, size = 0.8 + random() * 1.1, inland = shoreDistance(px, pz);
        if (inland < TREE_BELT.from || inland > TREE_BELT.to || isOn(px, pz, taken, TREE_ROOM)) continue;
        out.push(...pine(px, pz, size));
        left -= 1;
    }
    return out;
}

// ---- the roads and their lamps ----

const ROAD = { width: 1.5, height: 0.05, lampEvery: 6, lampSide: 1.15 } as const;

/** A lamp: its post and its light. */
export const lampAt = (x: number, z: number, scale = 1): ScenerySolid[] => [
    { shape: 'cyl', x, y: 0, z, w: 0.12 * scale, h: 1.5 * scale, d: 0.12 * scale, tone: 'placePost' },
    { shape: 'cyl', x, y: 1.5 * scale, z, w: 0.3 * scale, h: 0.34 * scale, d: 0.3 * scale, tone: 'lampLight' },
];

/** How far from its middle a town's ground ends in the direction (`dx`, `dz`), a unit vector. */
function edgeOf(site: TownSite, dx: number, dz: number): number {
    const { width, depth } = townSize(site);
    return Math.min(width / 2 / Math.max(Math.abs(dx), 1e-6), depth / 2 / Math.max(Math.abs(dz), 1e-6));
}

/** A road is laid in one length per lamp; a length that would cross taken ground is left out with its lamp. */
function road(from: TownSite, to: TownSite, taken: readonly GroundRect[]): ScenerySolid[] {
    const across = to.x - from.x, along = to.z - from.z, far = Math.hypot(across, along), dx = across / far, dz = along / far;
    const start = edgeOf(from, dx, dz), length = far - start - edgeOf(to, dx, dz);
    if (length <= 0) return [];
    const at = (run: number) => ({ x: from.x + dx * (start + run), z: from.z + dz * (start + run) });
    const out: ScenerySolid[] = [];
    const lamps = Math.max(1, Math.round(length / ROAD.lampEvery)), piece = length / lamps;
    for (let i = 0; i < lamps; i += 1) {
        const spots = [0, 0.25, 0.5, 0.75, 1].map((share) => at((i + share) * piece));
        if (spots.some((spot) => isOn(spot.x, spot.z, taken, ROAD.lampSide))) continue;
        const { x, z } = at((i + 0.5) * piece), side = i % 2 ? ROAD.lampSide : -ROAD.lampSide;
        out.push({ shape: 'box', x, y: 0, z, w: ROAD.width, h: ROAD.height, d: piece, turn: Math.atan2(dx, dz), tone: 'sandWet' });
        out.push(...lampAt(x + dz * side, z - dx * side));
    }
    return out;
}

// ---- the pier ----

const PIER = { x: -12, width: 2.2, plank: 0.9, gap: 0.12, from: 2, planks: 12, deck: 0.35 } as const;

function pier(taken: readonly GroundRect[]): ScenerySolid[] {
    const out: ScenerySolid[] = [];
    // From the sand on the south shore, out over the water.
    let shore = 0;
    while (isDryLand(PIER.x, shore)) shore += 0.5;
    for (let i = 0; i < PIER.planks; i += 1) {
        const z = shore - PIER.from + i * (PIER.plank + PIER.gap);
        if (isOn(PIER.x, z, taken, PIER.width / 2)) continue;
        out.push({ shape: 'box', x: PIER.x, y: PIER.deck, z, w: PIER.width, h: 0.12, d: PIER.plank, tone: 'bark' });
        if (i % 4 === 0) {
            for (const side of [-1, 1]) out.push({ shape: 'cyl', x: PIER.x + (side * PIER.width) / 2, y: 0, z, w: 0.2, h: 0.9, d: 0.2, tone: 'bark' });
        }
    }
    return out;
}

/** Everything on the open ground at this level. All of it leaves `taken` free (the sessions' areas); the trees leave the fixed sites free too. */
export function sceneryLayout(level: SceneryLevel, taken: readonly GroundRect[] = []): ScenerySolid[] {
    if (level === 'off') return [];
    const clear = [...fixedSites().map(({ rect }) => rect), ...taken];
    return [...TOWN_ROADS.flatMap(([from, to]) => road(TOWN_SITES[from], TOWN_SITES[to], taken)), ...pier(taken), ...pines(PINES[level], clear)];
}
