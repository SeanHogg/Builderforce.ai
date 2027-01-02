/**
 * What grows and stands on the island, one function for each thing the design draws (`pine`, `palm`, its rocks, parasols, boats and
 * pier): the same parts, proportions and colours. Where they stand is `sceneryPlan.ts`. Design units. Pure.
 */

import type { WorldTone } from '../../../scene/themeTokens';
import type { Solid } from '../solids/InstancedSolids';

export type ScenerySolid = Solid<WorldTone>;
/** A number from 0 up to 1, the next one at every call. */
export type Random = () => number;

type Look = Pick<ScenerySolid, 'shape' | 'tone' | 'sides' | 'unlit'>;
type Size = readonly [w: number, h: number, d: number];

/** A part given by its MIDDLE, turned about the vertical and leaning to its side: a solid stands on its foot and leans about that. */
function part(look: Look, x: number, y: number, z: number, [w, h, d]: Size, turn = 0, lean = 0): ScenerySolid {
    const out = (Math.sin(lean) * h) / 2;
    return {
        ...look, x: x + out * Math.cos(turn), y: y - (Math.cos(lean) * h) / 2, z: z - out * Math.sin(turn), w, h, d, turn,
        ...(lean ? { tilt: [0, lean] as const } : {}),
    };
}

const SPOT_SIDES = 12, LOG_SIDES = 8;
/** A flat spot of colour on the ground: a shadow, a pebble, light on the water. */
const spot = (tone: WorldTone, x: number, y: number, z: number, acrossX: number, acrossZ: number): ScenerySolid =>
    part({ shape: 'cyl', tone, sides: SPOT_SIDES, unlit: true }, x, y, z, [acrossX, 0.01, acrossZ]);
const log = (tone: WorldTone, x: number, y: number, z: number, across: number, h: number, lean = 0): ScenerySolid =>
    part({ shape: 'cyl', tone, sides: LOG_SIDES }, x, y, z, [across, h, across], 0, lean);

// ---- what grows ----

const PINE_PALETTES = [['firDeep', 'fir', 'firLight'], ['pineDeep', 'pine', 'pineLight']] as const;

export function pine(x: number, z: number, size: number, random: Random): ScenerySolid[] {
    const tiers = PINE_PALETTES[random() > 0.47 ? 1 : 0];
    return [
        spot('pineShade', x, 0.075, z, size * 2.18, size * 1.64),
        log('bark', x, size * 0.43, z, size * 0.26, size * 0.82),
        ...tiers.map((tone, i) => {
            const across = size * (0.95 - i * 0.16) * 2;
            return part({ shape: 'cone', tone }, x, size * (1.14 + i * 0.58), z, [across, size * 1.68, across], random() * 2);
        }),
    ];
}

const FRONDS = 9;

export function palm(x: number, z: number, size: number): ScenerySolid[] {
    return [
        spot('palmShade', x, 0.073, z, size * 2.3, size * 1.34),
        log('palmBark', x, size * 1.5, z, size * 0.3, size * 3, -0.12),
        ...Array.from({ length: FRONDS }, (_, i) => {
            const angle = i * 2.4;
            return part({ shape: 'rock', tone: i % 2 ? 'palmDeep' : 'palmLeaf' },
                x + size * (0.36 + Math.cos(angle) * 0.99), size * (3.1 + 0.23 * Math.cos(i * 3)), z - size * Math.sin(angle) * 0.99,
                [size * 2.72, size * 0.38, size * 0.78], angle, i % 2 ? 0.24 : -0.21);
        }),
    ];
}

export const tuft = (x: number, z: number, random: Random): ScenerySolid =>
    part({ shape: 'rock', tone: random() > 0.5 ? 'tuft' : 'tuftDeep' }, x, 0.17, z, [0.68, 0.54, 0.64]);

// ---- the beach ----

const ROCKS = 6;

export function rocks(x: number, z: number, random: Random): ScenerySolid[] {
    return Array.from({ length: ROCKS }, (_, i) => {
        const size = 0.56 + random() * 1.66;
        return part({ shape: 'rock', tone: i % 2 ? 'rockLight' : 'rock' }, x + random() * 3, 0.23, z + random() * 2, [size, size * 0.88, size * 0.86], random());
    });
}

export const pebble = (x: number, z: number): ScenerySolid => spot('pebble', x, 0.061, z, 0.34, 0.2);
export const glint = (x: number, z: number, random: Random): ScenerySolid =>
    spot(random() > 0.6 ? 'glint' : 'glintDeep', x, 0.047, z, 0.3 + random() * 1.24, 0.036 + random() * 0.11);

/** A parasol and the lounger in front of it. */
export function parasol(x: number, z: number, tone: WorldTone): ScenerySolid[] {
    return [
        log('parasolPole', x, 1, z, 0.132, 2),
        part({ shape: 'cone', tone, sides: 10 }, x, 2, z, [2.8, 0.85, 2.8]),
        part({ shape: 'box', tone: 'lounger' }, x + 0.4, 0.11, z + 1.3, [0.86, 0.05, 1.7], -0.25),
    ];
}

export function boat(x: number, z: number): ScenerySolid[] {
    const sail = (tone: WorldTone, dx: number, y: number, size: Size, lean: number) => part({ shape: 'cone', tone, sides: 4 }, x + dx, y, z, size, 0, lean);
    return [
        part({ shape: 'rock', tone: 'hull' }, x, 0.3, z, [3.8, 0.96, 1.66], 0.26),
        log('mast', x, 1.6, z, 0.1, 3.2),
        sail('sail', -0.56, 1.93, [1.44, 2.5, 0.34], -0.4),
        sail('sailStripe', 0.65, 1.67, [1.6, 2, 0.3], 0.49),
    ];
}

const PIER = { planks: 23, step: 0.44, pileEvery: 5 } as const;

/** From its first plank on the sand out over the water (+z). */
export function pier(x: number, z: number): ScenerySolid[] {
    return Array.from({ length: PIER.planks }, (_, i) => z + i * PIER.step).flatMap((at, i) => [
        part({ shape: 'box', tone: i % 2 ? 'plank' : 'plankLight' }, x, 0.21, at, [2.3, 0.22, 0.4]),
        ...(i % PIER.pileEvery ? [] : [-1, 1].map((side) => log('pile', x + side, 0.38, at, 0.22, 0.75))),
    ]);
}

// ---- the roads ----

/** A lamp: its post, its light and the cap over it. */
export const lamp = (x: number, z: number, scale = 1): ScenerySolid[] => [
    log('placePost', x, 0.39 * scale, z, 0.076 * scale, 0.78 * scale),
    part({ shape: 'cyl', tone: 'lampLight', sides: LOG_SIDES, unlit: true }, x, 0.84 * scale, z, [0.15 * scale, 0.23 * scale, 0.15 * scale]),
    log('placeSteel', x, 0.98 * scale, z, 0.212 * scale, 0.06 * scale),
];

/** How wide a road between two towns is, its edges included. */
const ROAD_WIDTH = 2.6;
const DASH = { every: 1.6, length: 0.7 } as const;

/** Where a road turns: a round plate under the ends of both lengths, as high as they are. */
export const roadBend = (x: number, z: number): ScenerySolid[] => [
    log('townRoadEdge', x, 0.06, z, ROAD_WIDTH, 0.05),
    log('townRoad', x, 0.1, z, ROAD_WIDTH - 0.4, 0.05),
];

/** One length of a road, `turn` being the way it runs (0 is +z). */
export function roadLength(x: number, z: number, length: number, turn: number): ScenerySolid[] {
    const dashes = Math.max(1, Math.round(length / DASH.every));
    return [
        part({ shape: 'box', tone: 'townRoadEdge' }, x, 0.06, z, [ROAD_WIDTH, 0.05, length], turn),
        part({ shape: 'box', tone: 'townRoad' }, x, 0.1, z, [ROAD_WIDTH - 0.4, 0.05, length], turn),
        ...Array.from({ length: dashes }, (_, i) => {
            const along = ((i + 0.5) / dashes - 0.5) * length;
            return part({ shape: 'box', tone: 'townRoadDash', unlit: true }, x + Math.sin(turn) * along, 0.15, z + Math.cos(turn) * along, [0.1, 0.02, DASH.length], turn);
        }),
    ];
}
