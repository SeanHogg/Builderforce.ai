/** The places of Idea Town and Make Town, as the systems mockup builds them (its `MODELS`). Each entry is one place's parts. */

import { ball, box, cyl, dome, each, figure, plate, QUARTER, ring, SIDES, windows, type BuildingPart, type Paint } from './kit';

const TOWERS: readonly (readonly [x: number, z: number, height: number, paint: Paint])[] =
    [[-1, -1, 2.6, 'w'], [0.1, -1.1, 3.6, 'h'], [1.1, -0.8, 2, 'd'], [-1.1, 0.3, 1.5, 'h+'], [1.1, 0.5, 1.4, 'w']];
const PINS = [0, 1, 2, 3, 4].map((i) => -0.9 + i * 0.45);

export const IDEA_MODELS = {
    /** A lit bulb in its socket. */
    create: [
        cyl('g', 0, 0, 0, 1.25, 0.35), cyl('d', 0, 0.35, 0, 0.62, 0.75), ring('g', 0, 0.6, 0, 0.62, 0.05, { rx: QUARTER }), ring('g', 0, 0.85, 0, 0.62, 0.05, { rx: QUARTER }),
        cyl('h', 0, 1.1, 0, 0.6, 0.6, 1), ball('!h+', 0, 2.35, 0, 1.2),
    ],
    /** A house of files. */
    library: [
        box('g', 0, 0, 0, 3, 0.25, 2.2), box('w', 0, 0.25, 0, 2.8, 1.5, 1.9), ...each([0, 1, 2, 3, 4, 5], (i) => box(i % 3 ? 'd' : 'h', -1.1 + i * 0.44, 0.45, 0.97, 0.3, 1.1, 0.06)),
        box('h', 0, 1.75, 0, 3.1, 0.22, 2.2), box('w', 0, 1.97, -0.2, 1.9, 0.7, 1.1), ...windows(0, 2.15, 0.37, 0.4, 1, 4), box('h', 0, 2.67, -0.2, 2.1, 0.16, 1.3),
    ],
    /** A page on a stand. */
    landing: [
        box('g', 0, 0, 0, 1.4, 0.18, 0.9, { r: 0.2 }), box('g', 0, 0.18, 0, 0.3, 0.7, 0.2), box('k', 0, 0.8, 0, 2.9, 1.9, 0.22), box('h', 0, 2.4, 0.12, 2.9, 0.3, 0.04),
        box('w', -0.6, 1.75, 0.12, 1.3, 0.24, 0.04), box('g', -0.6, 1.45, 0.12, 1.3, 0.12, 0.04), box('h', -0.95, 1.05, 0.12, 0.6, 0.24, 0.04), box('glass', 0.8, 1.05, 0.12, 0.95, 1.1, 0.04),
    ],
} satisfies Record<string, readonly BuildingPart[]>;

export const MAKE_MODELS = {
    /** A building going up, its crane beside it. */
    projects: [
        box('g', -0.4, 0, 0.2, 1.9, 1.1, 1.7), box('w', -0.4, 1.1, 0.2, 1.7, 1, 1.5), ...windows(-0.4, 0.25, 1.06, 0.42, 2, 4, 0.45), ...windows(-0.4, 1.3, 0.96, 0.42, 1, 3),
        ...each([-1.1, 0.3], (x) => each([-0.4, 0.8], (z) => box('h', x, 2.1, z, 0.1, 0.8, 0.1))),
        box('gold', 1.2, 0, -0.8, 0.22, 3.9, 0.22), box('gold', 0.1, 3.6, -0.8, 3, 0.18, 0.18), box('d', 1.5, 3.2, -0.8, 0.5, 0.42, 0.4), box('k', -1.1, 2.6, -0.8, 0.03, 1, 0.03),
        box('h', -1.1, 2.3, -0.8, 0.5, 0.32, 0.4),
    ],
    /** An office with three agents in front of it. */
    workforce: [
        box('w', 0, 0, -0.7, 3, 1.6, 1.2), ...windows(0, 0.3, -0.08, 0.44, 2, 6, 0.6), box('h', 0, 1.6, -0.7, 3.2, 0.2, 1.4), box('w', 0, 1.8, -0.8, 1.3, 1.1, 0.9),
        ...windows(0, 2.1, -0.33, 0.36, 1, 3), box('h', 0, 2.9, -0.8, 1.5, 0.18, 1.1), ...figure('h', -1, 0.7), ...figure('gold', 0, 1), ...figure('reach', 1, 0.7),
    ],
    /** A chip on its pins. */
    embedded: [
        box('k', 0, 0.3, 0, 2.5, 0.5, 2.5, { r: 0.2 }), box('h', 0, 0.8, 0, 1.5, 0.18, 1.5, { r: 0.15 }), box('!h+', 0, 0.98, 0, 0.7, 0.05, 0.7),
        ...each(PINS, (at) => each(SIDES, (s) => [box('gold', at, 0, s * 1.4, 0.18, 0.42, 0.34), box('gold', s * 1.4, 0, at, 0.34, 0.42, 0.18)])),
    ],
    /** A bug on a glass dome. */
    quality: [
        cyl('g', 0, 0, 0, 1.5, 0.4), dome('glass', 0, 0.4, 0, 1.35), cyl('h', 0, 0.4, 0, 1.4, 0.12), ball('red', 0, 1.7, 0, 0.42), box('k', 0, 1.7, 0, 0.06, 0.46, 0.86),
        ...each(SIDES, (s) => each([-0.22, 0, 0.22], (z) => box('k', s * 0.48, 1.72, z, 0.3, 0.05, 0.05))),
    ],
    /** A control tower, its light on. */
    reliability: [
        cyl('w', 0, 0, 0, 0.85, 2.3, 0.55), cyl('h', 0, 0.7, 0, 0.78, 0.3, 0.74), cyl('d', 0, 2.3, 0, 0.6, 0.15, 1), cyl('glass', 0, 2.45, 0, 1, 0.5, 1.1, 8),
        cyl('h', 0, 2.95, 0, 1.2, 0.2), cyl('g', 0, 3.15, 0, 0.05, 0.5), ball('!red', 0, 3.7, 0, 0.15),
    ],
    /** Books laid on each other, one open on top. */
    knowledge: [
        ...each<Paint>(['make-', 'h', 'w', 'make+'], (c, i) => {
            const odd = i % 2, ry = odd ? -0.08 : 0.1;
            return [box(c, odd * 0.18 - 0.1, i * 0.5, 0, 2.6, 0.46, 1.8, { ry }), box('w', odd * 0.18, i * 0.5 + 0.08, 0.04, 2.6, 0.3, 1.8, { ry })];
        }),
        plate('h', [[-1, 0], [0, 0.16], [1, 0], [1.1, 0.5], [0, 0.3], [-1.1, 0.5]], 0, 1.3, 0, 2.05),
    ],
    /** The code as a city, HQ's lit roof among its towers. */
    city: [
        box('g', 0, 0, 0, 3.4, 0.2, 3.4, { r: 0.3 }),
        ...each(TOWERS, ([x, z, height, c]) => [box(c, x, 0.2, z, 0.85, height, 0.85), ...windows(x, 0.4, z + 0.43, 0.24, Math.floor(height / 0.5) - 1, 3)]),
        cyl('gold', 0, 0.2, 0.8, 0.75, 0.35, 0.75, 32), cyl('!lit', 0, 0.55, 0.8, 0.5, 0.06),
    ],
} satisfies Record<string, readonly BuildingPart[]>;