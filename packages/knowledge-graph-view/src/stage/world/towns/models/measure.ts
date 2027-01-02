/** The places of Measure Town, as the systems mockup builds them (its `MODELS`). Each entry is one place's parts. */

import { ball, box, cyl, dome, each, plate, QUARTER, SIDES, type BuildingPart } from './kit';

/** The stacks of coins: where each stands, and how many lie in it. */
const COINS = [[-0.7, 0.2, 5], [0.55, -0.4, 9], [0.5, 0.85, 3]] as const;
const COIN = 0.24;

export const MEASURE_MODELS = {
    /** An observatory, its telescope out. */
    overview: [
        cyl('w', 0, 0, 0, 1.3, 1.2),
        ...each([0, 1, 2, 3, 4, 5, 6].map((i) => -0.6 + i * 0.45), (ry) => box('!lit', Math.sin(ry) * 1.29, 0.45, Math.cos(ry) * 1.29, 0.24, 0.4, 0.06, { ry })),
        cyl('h', 0, 1.2, 0, 1.42, 0.16), dome('h+', 0, 1.36, 0, 1.25), cyl('d', 0.2, 1.9, 0.2, 0.22, 1.7, 0.26, 20, { rx: 0.75, rz: -0.5 }),
    ],
    /** A robot's head. */
    ai: [
        cyl('d', 0, 0, 0, 0.9, 0.35), box('h', 0, 0.35, 0, 2.3, 1.7, 1.7, { r: 0.35 }), box('k', 0, 0.75, 0.86, 1.7, 0.85, 0.06), box('!lit', -0.4, 1, 0.9, 0.2, 0.4, 0.04),
        box('!lit', 0.4, 1, 0.9, 0.2, 0.4, 0.04), cyl('g', 0, 2.05, 0, 0.06, 0.5), ball('!h+', 0, 2.7, 0, 0.2), ...each(SIDES, (s) => cyl('g', s * 1.15, 1.2, 0, 0.36, 0.2, 0.36, 20, { rz: -s * QUARTER })),
    ],
    /** A van. */
    delivery: [
        box('d', 0, 0.3, 0, 3, 0.2, 1.2), box('w', -0.45, 0.5, 0, 2, 1.5, 1.3), box('h', -0.45, 1, 0.66, 1.6, 0.4, 0.04), box('h', 1.05, 0.5, 0, 0.9, 1.05, 1.2), box('glass', 1.3, 1, 0, 0.46, 0.42, 1.1),
        ...each([-0.95, 0.95], (x) => each([-0.62, 0.62], (z) => cyl('k', x, 0.34, z - 0.1, 0.33, 0.2, 0.33, 20, { rx: QUARTER }))),
    ],
    /** A joystick. */
    autonomy: [
        box('d', 0, 0, 0, 2.4, 0.7, 2, { r: 0.3 }), box('h', 0, 0.7, 0, 2.1, 0.12, 1.7, { r: 0.3 }), cyl('g', -0.3, 0.8, 0, 0.13, 1.5), ball('red', -0.3, 2.5, 0, 0.42),
        cyl('gold', 0.65, 0.82, 0.3, 0.2, 0.16), cyl('run', 0.65, 0.82, -0.3, 0.2, 0.16),
    ],
    /** Stacks of coins. */
    costs: each(COINS, ([x, z, count]) => [
        ...each(Array.from({ length: count }, (_, i) => i), (i) => cyl(i % 2 ? 'gold' : 'idea-', x, i * COIN, z, 0.62, 0.22)), cyl('!gold+', x, count * COIN, z, 0.36, 0.02),
    ]),
    /** A monitor with a heartbeat on it. */
    devex: [
        box('w', 0, 0, 0, 2.8, 2, 1, { r: 0.2 }), box('k', 0, 0.35, 0.5, 2.3, 1.3, 0.06),
        plate('!h+', [[-1.05, 0], [-0.5, 0], [-0.3, 0.4], [-0.05, -0.4], [0.2, 0.15], [0.35, 0], [1.05, 0], [1.05, -0.09], [0.3, -0.09], [0.2, 0], [-0.05, -0.6], [-0.3, 0.2], [-0.45, -0.09], [-1.05, -0.09]], 0.57, 0.04, 0, 1.05),
        box('h', 0, 2, 0, 2.8, 0.16, 1, { r: 0.2 }),
    ],
    /** A shield with a tick. */
    compliance: [
        cyl('g', 0, 0, 0, 1, 0.25), plate('h', [[0, 0], [1.05, 0.85], [1.05, 2.3], [0, 2.75], [-1.05, 2.3], [-1.05, 0.85]], 0, 0.5, 0, 0.2),
        plate('w', [[-0.55, 1.45], [-0.15, 1], [0.6, 1.9], [0.42, 2.05], [-0.15, 1.35], [-0.4, 1.62]], 0.3, 0.1, 0, 0.2),
    ],
    /** A bell. */
    alerts: [
        cyl('g', 0, 0, 0, 0.9, 0.2), ball('h-', 0, 0.55, 0, 0.26), cyl('h', 0, 0.7, 0, 1.15, 0.3, 0.95), cyl('h', 0, 1, 0, 0.95, 1.1, 0.7), dome('h', 0, 2.1, 0, 0.7), cyl('gold', 0, 2.75, 0, 0.13, 0.3),
        ball('!red', 0.75, 2.6, 0.5, 0.3),
    ],
    /** A camera. */
    reviews: [
        box('d', 0, 0.2, 0, 2.7, 1.7, 1, { r: 0.25 }), box('h', 0, 1.4, 0, 2.74, 0.24, 1.04, { r: 0.25 }), box('g', -0.7, 1.9, 0, 0.7, 0.25, 0.6),
        cyl('w', 0, 1, 0.45, 0.62, 0.4, 0.62, 28, { rx: QUARTER }), cyl('k', 0, 1, 0.8, 0.45, 0.1, 0.45, 28, { rx: QUARTER }), cyl('glass', 0, 1, 0.86, 0.26, 0.08, 0.26, 24, { rx: QUARTER }),
    ],
    /** A funnel taking boxes in. */
    import: [
        ...each([0.8, 2.4, 4, 5.5], (a) => box('g', Math.sin(a) * 0.8, 0, Math.cos(a) * 0.8, 0.12, 1.6, 0.12)), cyl('h', 0, 0.8, 0, 0.28, 0.7), cyl('h', 0, 1.5, 0, 0.28, 1.2, 1.35),
        cyl('h+', 0, 2.7, 0, 1.4, 0.14), box('gold', -0.3, 2.84, 0.2, 0.45, 0.45, 0.45, { ry: 0.4 }), box('w', 0.4, 2.84, -0.2, 0.5, 0.5, 0.5),
    ],
} satisfies Record<string, readonly BuildingPart[]>;
