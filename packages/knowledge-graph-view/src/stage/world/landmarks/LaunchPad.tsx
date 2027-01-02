/**
 * The launch pad (Reach; the design's `LAUNCH`, M:2710): a round lit pad, the white rocket with its blue nose, portholes and three
 * swept fins on its engine, the lattice gantry with its arms, and the fuel tank.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { ball, box, cyl, dome, each, plate, QUARTER, ring, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

const around = (count: number): number[] => Array.from({ length: count }, (_, i) => (i * Math.PI * 2) / count);

const PAD: readonly LandmarkPart[] = [
    cyl('dark', 0, 0, 0, 3.2, 0.14, 3.15, 48),
    cyl('!blue', 0, 0.14, 0, 3.12, 0.05, 3.12, 48),
    cyl('trim', 0, 0.19, 0, 3.08, 0.13, 3, 48),
    ring('pale', 0, 0.33, 0, 2.2, 0.03, { rx: QUARTER }),
    cyl('dark', 0, 0.3, 0, 1.25, 0.06, 1.15, 40),
    ...each(around(8), (a) => cyl('!yellow', Math.cos(a) * 2.7, 0.32, Math.sin(a) * 2.7, 0.08, 0.07, 0.06, 12)),
];

/** A fin: swept back, its long edge on the hull. */
const FIN: readonly (readonly [number, number])[] = [[-0.3, 0.3], [0.32, 0], [0.32, 0.5], [-0.3, 1.25]];

const ROCKET: readonly LandmarkPart[] = [
    // The engine, and the three feet it stands on.
    cyl('dark', 0, 0.42, 0, 0.42, 0.34, 0.24, 24), cyl('!orange', 0, 0.44, 0, 0.3, 0.03, 0.3, 24),
    cyl('steel', 0, 0.74, 0, 0.5, 0.1, 0.6, 32),
    cyl('white', 0, 0.84, 0, 0.6, 2.5, 0.6, 32), cyl('white', 0, 3.34, 0, 0.6, 0.5, 0.5, 32),
    cyl('blue', 0, 1.16, 0, 0.612, 0.16, 0.612, 32), cyl('blue', 0, 3.1, 0, 0.612, 0.1, 0.612, 32),
    cyl('blue', 0, 3.84, 0, 0.5, 0.55, 0.36, 32), cyl('blue', 0, 4.39, 0, 0.36, 0.4, 0.17, 32), ball('blue', 0, 4.79, 0, 0.17), cyl('steel', 0, 4.9, 0, 0.025, 0.3, 0.01, 8),
    ...each([2.72, 2.1], (y, i) => [
        ring('steel', 0, y, 0.59, 0.19 - i * 0.05, 0.04), cyl('!glass', 0, y, 0.54, 0.17 - i * 0.05, 0.06, 0.17 - i * 0.05, 20, { rx: QUARTER }),
    ]),
    ...each(around(3), (a): LandmarkPart[] => [
        { ...plate('blue', FIN, Math.sin(a) * 0.86, 0.09, 0, 0.45), x: Math.cos(a) * 0.86, turn: -a },
        cyl('dark', Math.cos(a) * 1.1, 0.32, Math.sin(a) * 1.1, 0.1, 0.16, 0.06, 12),
    ]),
];

const GANTRY_X = 1.75, GANTRY_TOP = 4.6;
const GANTRY: readonly LandmarkPart[] = [
    box('dark', GANTRY_X, 0.3, 0, 0.9, 0.12, 0.9, { r: 0.1 }),
    ...each([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const, ([x, z]) => box('steel', GANTRY_X + x * 0.24, 0.4, z * 0.24, 0.08, GANTRY_TOP - 0.4, 0.08)),
    ...each([1.1, 1.8, 2.5, 3.2, 3.9, 4.55], (y) => box('steel', GANTRY_X, y, 0, 0.56, 0.06, 0.56)),
    ...each([1.9, 3.3], (y) => [box('yellow', GANTRY_X - 0.66, y, 0, 0.86, 0.1, 0.22), box('dark', GANTRY_X - 1.08, y - 0.06, 0, 0.1, 0.22, 0.34)]),
    cyl('steel', GANTRY_X, GANTRY_TOP, 0, 0.03, 0.4, 0.02, 8), ball('!red', GANTRY_X, GANTRY_TOP + 0.44, 0, 0.08),
];

const TANK: readonly LandmarkPart[] = [
    cyl('dark', -1.75, 0.3, -1.1, 0.52, 0.1, 0.52, 28), cyl('pale', -1.75, 0.4, -1.1, 0.46, 1.1, 0.46, 28), dome('pale', -1.75, 1.5, -1.1, 0.46),
    cyl('!teal', -1.75, 0.85, -1.1, 0.468, 0.08, 0.468, 28), cyl('steel', -1.45, 0.42, -0.85, 0.05, 1.35, 0.05, 10, { rz: -QUARTER, ry: -0.6 }),
];

export const SOLIDS: readonly LandmarkPart[] = [...PAD, ...ROCKET, ...GANTRY, ...TANK];

export function LaunchPad({ tones }: LandmarkProps) {
    return <MergedSolids name="launch-pad" solids={SOLIDS} tones={tones} shadow="both" />;
}
