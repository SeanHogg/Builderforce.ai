/**
 * The workshop (the fix queue; the design's `WORKSHOP`, M:2708): timber walls on a lit slab, a pitched roof with a chimney, the open
 * bay with a job on its bench, and the yellow gear sign.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { box, cyl, each, QUARTER, ring, slab, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

const GEAR = { x: -2.32, y: 1.45 } as const;

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('orange', 5.1, 4.4, 0.15),
    box('orange', 0, 0.15, 0, 4.4, 2.1, 3.6, { r: 0.1 }), box('dark', 0, 0.15, 0, 4.46, 0.18, 3.66, { r: 0.12 }),
    ...each([-1.46, -0.72, 0.72, 1.46], (x) => box('orange-', x * 1.45, 0.3, 1.8, 0.09, 1.95, 0.06)),
    box('trim', 0, 2.42, 0, 4.9, 0.16, 4, { rz: 0.2 }), box('slate', 0, 2.58, 0, 4.5, 0.06, 3.6, { rz: 0.2 }),
    cyl('steel', 1.4, 2.5, -0.9, 0.17, 1, 0.17, 20), cyl('dark', 1.4, 3.5, -0.9, 0.24, 0.1, 0.2, 20),
    // The bay, its light, the bench and the job on it.
    box('dark', 0, 0.15, 1.79, 1.9, 1.65, 0.06), box('!glass', 0, 1.6, 1.84, 1.7, 0.08, 0.04), ...each([0.5, 0.8, 1.1], (y) => box('slate', 0, y + 0.25, 1.83, 1.75, 0.03, 0.02)),
    box('pale', 0, 0.55, 2, 1.1, 0.08, 0.34), ...each([-0.45, 0.45], (x) => box('steel', x, 0.15, 2, 0.07, 0.4, 0.26)),
    cyl('blue', -0.2, 0.63, 2, 0.12, 0.22, 0.08, 16), box('red', 0.25, 0.63, 2, 0.34, 0.16, 0.2, { r: 0.03 }),
    // The gear, facing west: its ring, its teeth and its hub.
    ring('yellow', GEAR.x, GEAR.y, 0, 0.52, 0.13, { ry: QUARTER }), cyl('yellow', GEAR.x + 0.06, GEAR.y, 0, 0.2, 0.14, 0.2, 20, { rz: QUARTER }),
    ...each(Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4), (a) => box('yellow', GEAR.x, GEAR.y - 0.1 + Math.sin(a) * 0.7, Math.cos(a) * 0.7, 0.18, 0.2, 0.2)),
    ...each([0, QUARTER], (a) => box('yellow', GEAR.x, a ? GEAR.y - 0.5 : GEAR.y - 0.05, 0, 0.1, a ? 1 : 0.1, a ? 0.1 : 1)),
];

export function Workshop({ tones }: LandmarkProps) {
    return <MergedSolids name="workshop" solids={SOLIDS} tones={tones} shadow="both" />;
}
