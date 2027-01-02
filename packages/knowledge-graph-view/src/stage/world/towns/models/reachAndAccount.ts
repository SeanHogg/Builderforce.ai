/** The places of Reach Town and My account, as the systems mockup builds them (its `MODELS`). Each entry is one place's parts. */

import { ball, box, cyl, each, gable, plate, QUARTER, ring, SIDES, type BuildingPart } from './kit';

const FRUIT = [['red', -0.9], ['gold', -0.3], ['run', 0.3], ['make', 0.9]] as const;
/** A pointed bracket, for the right side. */
const BRACKET = [[0, 0], [0.75, 1], [0.45, 1], [-0.35, 0], [0.45, -1], [0.75, -1]] as const;
/** The cog's middle. */
const COG = 1.55;

export const REACH_MODELS = {
    /** A market stall under its striped awning. */
    marketplace: [
        box('wood', 0, 0, 0.1, 2.9, 0.75, 1.3), ...each([-1.35, 1.35], (x) => each([-0.7, 0.85], (z) => box('w', x, 0, z, 0.12, 2.1, 0.12))),
        ...each([0, 1, 2, 3, 4, 5], (i) => box(i % 2 ? 'w' : 'h', -1.25 + i * 0.5, 2, 0.1, 0.5, 0.14, 2.3, { rx: 0.22 })),
        ...each(FRUIT, ([c, x]) => [ball(c, x, 0.92, 0.35, 0.2), ball(c, x + 0.2, 0.9, -0.05, 0.18)]),
    ],
    /** A tag: two brackets and a slash. */
    developers: [
        box('k', 0, 0, 0, 3, 0.3, 1.5, { r: 0.2 }), ...each(SIDES, (s) => plate('h', BRACKET.map(([x, y]) => [x * s, y] as const), 0, 0.5, s * -1.05, 1.5)), box('w', 0, 0.6, 0, 0.24, 1.9, 0.5, { rz: -0.25 }),
    ],
    /** A winners' stand with its cup. */
    sales: [
        box('w', -0.95, 0, 0, 0.95, 1.1, 1.1), box('h', 0, 0, 0, 0.95, 1.8, 1.1), box('w', 0.95, 0, 0, 0.95, 0.7, 1.1), cyl('gold', 0, 1.8, 0, 0.3, 0.12), cyl('gold', 0, 1.9, 0, 0.08, 0.35),
        cyl('gold', 0, 2.2, 0, 0.2, 0.6, 0.45), ...each(SIDES, (s) => ring('gold', s * 0.42, 2.55, 0, 0.16, 0.05)),
    ],
    /** An app somebody installed: its tile. The icon on its face is the app's own (`AppFaces`). */
    app: [
        box('g', 0, 0, 0, 2.2, 0.25, 1.3, { r: 0.2 }), box('h', 0, 1.55, -0.25, 2.7, 0.5, 2.7, { r: 0.55, rx: QUARTER }), box('w', 0, 1.55, 0.25, 2.3, 0.05, 2.3, { r: 0.42, rx: QUARTER }),
    ],
} satisfies Record<string, readonly BuildingPart[]>;

/** Where an app's icon lies on its tile, and how large. */
export const APP_FACE = { y: 1.55, z: 0.32, size: 1.7 } as const;

export const ACCOUNT_MODELS = {
    /** A house. */
    dashboard: [
        box('w', 0, 0, 0, 2.5, 1.4, 1.8), gable('h', 0, 1.4, 0, 3, 1.25, 2.1), box('wood', -0.5, 0, 0.91, 0.5, 0.95, 0.05), box('!lit', 0.5, 0.5, 0.91, 0.7, 0.55, 0.05), box('g', 0.8, 1.9, -0.4, 0.32, 1, 0.32),
    ],
    /** A bust on its stand. */
    profile: [cyl('g', 0, 0, 0, 0.95, 0.5), cyl('w', 0, 0.5, 0, 0.8, 0.15), cyl('h', 0, 0.65, 0, 0.75, 1.1, 0.42), ball('w', 0, 2.2, 0, 0.55)],
    /** A desk with its screen on. */
    workspace: [
        box('wood', 0, 0.95, 0, 2.7, 0.16, 1.4), ...each([-1.2, 1.2], (x) => each([-0.55, 0.55], (z) => box('d', x, 0, z, 0.12, 0.95, 0.12))), box('k', 0, 1.35, -0.2, 1.6, 1, 0.1),
        box('!h+', 0, 1.45, -0.14, 1.4, 0.8, 0.02), box('g', 0, 1.1, -0.2, 0.2, 0.3, 0.1), box('w', 0, 1.11, 0.35, 1, 0.06, 0.36), cyl('red', 1, 1.11, 0.2, 0.13, 0.28),
    ],
    /** A clock tower. */
    timecard: [
        box('w', 0, 0, 0, 1.3, 2.5, 1.3), box('h', 0, 0.35, 0, 1.36, 0.16, 1.36), cyl('h', 0, 1.75, 0.6, 0.52, 0.1, 0.52, 32, { rx: QUARTER }), cyl('!w', 0, 1.75, 0.68, 0.43, 0.04, 0.43, 32, { rx: QUARTER }),
        box('k', 0, 1.75, 0.73, 0.06, 0.32, 0.02), box('k', 0.1, 1.72, 0.73, 0.24, 0.06, 0.02), box('h', 0, 2.5, 0, 1.55, 0.14, 1.55), cyl('h', 0, 2.64, 0, 1.05, 1.05, 0, 4, { ry: QUARTER / 2 }),
    ],
    /** A cog. */
    settings: [
        cyl('d', 0, 0, 0, 1, 0.25), cyl('h', 0, COG, -0.25, 0.85, 0.5, 0.85, 32, { rx: QUARTER }),
        ...each([0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * QUARTER) / 2), (a) => box('h', Math.sin(a) * 0.95, COG + Math.cos(a) * 0.95 - 0.19, 0, 0.38, 0.38, 0.46)),
        cyl('w', 0, COG, -0.27, 0.38, 0.56, 0.38, 28, { rx: QUARTER }),
    ],
} satisfies Record<string, readonly BuildingPart[]>;
