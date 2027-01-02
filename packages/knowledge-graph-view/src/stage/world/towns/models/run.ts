/** The places of Run Town, as the systems mockup builds them (its `MODELS`). Each entry is one place's parts. */

import { ball, box, cyl, each, gable, plate, QUARTER, ring, SIDES, windows, type BuildingPart, type Paint } from './kit';

/** A house under a gable, its door and window to the south. */
const house = (x: number, z: number, roof: Paint): BuildingPart[] => [
    box('w', x, 0, z, 1.2, 0.9, 1), gable(roof, x, 0.9, z, 1.45, 0.7, 1.2), box('k', x, 0, z + 0.51, 0.26, 0.55, 0.04), box('!lit', x + 0.38, 0.4, z + 0.51, 0.22, 0.25, 0.04),
];

export const RUN_MODELS = {
    /** A megaphone on its stand. */
    growth: [
        cyl('d', 0, 0, 0, 0.14, 1.7), cyl('g', 0, 0, 0, 0.8, 0.2), cyl('h', 0.9, 2.1, 0, 0.95, 1.6, 0.28, 28, { rz: QUARTER }), cyl('w', 1.1, 2.1, 0, 1, 0.2, 0.95, 28, { rz: QUARTER }),
        cyl('d', -0.65, 2.1, 0, 0.32, 0.4, 0.32, 28, { rz: QUARTER }), box('h-', -0.4, 1.2, 0, 0.25, 0.8, 0.25),
    ],
    /** A mailbox with its flag up. */
    inbox: [
        box('wood', 0, 0, 0, 0.3, 1.2, 0.3), box('h', 0, 1.2, 0, 1.4, 0.8, 2.2), cyl('h', 0, 2, -1.1, 0.7, 2.2, 0.7, 28, { rx: QUARTER }), box('k', 0, 1.35, 1.11, 1, 0.7, 0.05),
        box('w', 0, 1.45, 1.2, 0.8, 0.5, 0.3), box('red', 0.78, 1.9, 0.3, 0.08, 0.9, 0.12), box('red', 0.78, 2.5, 0.05, 0.08, 0.32, 0.5),
    ],
    /** A bank behind its columns. */
    finance: [
        box('g', 0, 0, 0, 3.1, 0.22, 2.3), box('g', 0, 0.22, 0, 2.8, 0.16, 2), box('w', 0, 0.38, -0.2, 2.2, 1.4, 1.2), ...each([-1.05, -0.35, 0.35, 1.05], (x) => cyl('w', x, 0.38, 0.7, 0.16, 1.4)),
        box('w', 0, 1.78, 0, 2.8, 0.25, 2), gable('h', 0, 2.03, 0, 2.9, 0.85, 2.1), cyl('gold', 0, 2.35, 1.05, 0.26, 0.08, 0.26, 24, { rx: QUARTER }),
    ],
    /** Rising bars with an arrow over them. */
    revenue: [
        ...each([0.8, 1.5, 2.2, 3.1], (height, i) => box(i === 3 ? 'h' : i % 2 ? 'h+' : 'h-', -1.15 + i * 0.75, 0, 0, 0.62, height, 1.3)),
        plate('w', [[-1.4, 1.2], [-0.4, 2], [0.2, 1.8], [1.1, 3.4], [0.85, 3.45], [1.45, 3.9], [1.55, 3.15], [1.32, 3.25], [0.3, 1.5], [-0.4, 1.7], [-1.3, 1]], 0.85, 0.1, 0, 0.15),
    ],
    /** Three homes. */
    peopleops: [...house(-0.85, -0.6, 'h'), ...house(0.85, -0.6, 'gold'), ...house(0, 0.8, 'reach')],
    /** A school under a graduate's cap. */
    learning: [
        box('w', 0, 0, 0, 2.5, 1.3, 1.5), ...windows(0, 0.25, 0.76, 0.5, 2, 4, 0.5), box('g', 0, 1.3, 0, 2.7, 0.14, 1.7), cyl('k', 0, 1.44, 0, 0.75, 0.5, 0.7),
        box('h', 0, 1.94, 0, 2.1, 0.14, 2.1, { ry: QUARTER / 2 }), ball('gold', 0, 2.1, 0, 0.12), box('gold', 1.2, 1.2, 0.5, 0.06, 0.8, 0.06),
    ],
    /** A briefcase. */
    hiring: [
        box('d', 0, 0, 0, 2.8, 1.9, 1.3, { r: 0.2 }), box('h', 0, 0.75, 0, 2.86, 0.28, 1.36, { r: 0.2 }), box('gold', 0, 0.65, 0.7, 0.42, 0.5, 0.1),
        ...each([-0.5, 0.5], (x) => box('k', x, 1.9, 0, 0.16, 0.5, 0.2)), box('k', 0, 2.3, 0, 1.16, 0.16, 0.2),
    ],
    /** A résumé standing on its edge. */
    career: [
        box('g', 0, 0, 0, 2.2, 0.25, 1.1, { r: 0.2 }), box('w', 0, 0.25, 0, 2, 2.8, 0.22), cyl('h', -0.5, 2.5, 0.13, 0.28, 0.06, 0.28, 24, { rx: QUARTER }),
        box('h', 0.4, 2.55, 0.12, 0.8, 0.14, 0.04), box('g', 0.4, 2.3, 0.12, 0.8, 0.1, 0.04), ...each([0, 1, 2, 3, 4], (i) => box('g', 0, 1.75 - i * 0.27, 0.12, 1.5 - (i % 2) * 0.4, 0.1, 0.04)),
    ],
    /** A tower with a cut stone on its roof. */
    investor: [
        box('g', 0, 0, 0, 1.7, 0.25, 1.7), box('d', 0, 0.25, 0, 1.4, 2.3, 1.4), ...windows(0, 0.5, 0.71, 0.32, 4, 4, 0.5), cyl('h', 0, 2.6, 0, 0.05, 0.75, 0.75, 6), cyl('h+', 0, 3.35, 0, 0.75, 0.35, 0.45, 6),
    ],
    /** A keep with a shield over its gate. */
    governance: [
        box('g', 0, 0, 0, 2.2, 1.6, 1.6), ...each([-1.15, 1.15], (x) => [cyl('w', x, 0, 0.2, 0.5, 2.2), cyl('h', x, 2.2, 0.2, 0.65, 0.8, 0)]),
        ...each([0, 1, 2, 3], (i) => box('g', -0.6 + i * 0.4, 1.6, 0.7, 0.22, 0.25, 0.2)),
        plate('h', [[0, -0.65], [0.55, -0.2], [0.55, 0.45], [0, 0.6], [-0.55, 0.45], [-0.55, -0.2]], 0.85, 0.12, 0, 0.85), box('w', 0, 0.6, 0.93, 0.12, 0.55, 0.04), box('w', 0, 0.85, 0.93, 0.4, 0.12, 0.04),
    ],
    /** Two speech bubbles. */
    support: [
        box('g', 0, 0, 0, 1.8, 0.2, 1.2, { r: 0.2 }), box('h', -0.2, 0.9, 0, 2.3, 1.4, 0.6, { r: 0.2 }), plate('h', [[0, 0], [0.7, 0.7], [-0.2, 0.7]], 0, 0.5, -0.9, 0.35),
        ...each([-0.8, -0.2, 0.4], (x) => ball('w', x, 1.6, 0.32, 0.15)), box('w', 0.9, 0.4, 0.5, 1.1, 0.8, 0.4, { r: 0.12 }), box('h', 0.9, 0.75, 0.72, 0.7, 0.1, 0.04),
    ],
    /** A core inside its rings. */
    orchestration: [
        cyl('g', 0, 0, 0, 1.4, 0.25), ring('h', 0, 1.9, 0, 1.35, 0.1), ring('h+', 0, 1.9, 0, 1.05, 0.08, { ry: 1.1 }), ring('w', 0, 1.9, 0, 0.75, 0.07, { rx: 1.2 }), ball('!h+', 0, 1.9, 0, 0.36),
        cyl('d', 0, 0.25, 0, 0.1, 0.4),
    ],
    /** Scales. */
    disputes: [
        cyl('g', 0, 0, 0, 0.9, 0.25), cyl('w', 0, 0.25, 0, 0.12, 2.5), ball('h', 0, 2.85, 0, 0.2), box('h', 0, 2.45, 0, 2.7, 0.12, 0.14),
        ...each(SIDES, (s) => [cyl('g', s * 1.2, 1.25, 0, 0.02, 1.2), cyl('gold', s * 1.2, 1.1, 0, 0.3, 0.2, 0.62)]),
    ],
} satisfies Record<string, readonly BuildingPart[]>;
