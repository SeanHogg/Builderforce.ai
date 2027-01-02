/**
 * The site office (Reviews; the design's `OFFICE`, M:2704): ochre walls on a lit slab, a slate roof with its edge, a door under a
 * canopy, lit windows, and the plans on their stand outside.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { ball, box, cyl, each, slab, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('yellow', 5.2, 4, 0.15),
    box('yellow', 0, 0.15, 0, 4.4, 2.3, 3, { r: 0.16 }), box('dark', 0, 0.15, 0, 4.46, 0.2, 3.06, { r: 0.18 }),
    box('trim', 0, 2.45, 0, 4.8, 0.2, 3.4, { r: 0.24 }), box('slate', 0, 2.65, 0, 4.4, 0.1, 3, { r: 0.2 }),
    // On the roof: the air handler and a mast.
    box('pale', 1.2, 2.75, -0.5, 0.9, 0.34, 0.7, { r: 0.08 }), cyl('dark', 1.2, 3.09, -0.5, 0.24, 0.04, 0.24, 24), cyl('steel', -1.6, 2.75, -0.8, 0.03, 0.9, 0.02, 8), ball('!red', -1.6, 3.68, -0.8, 0.06),
    // The door, its canopy, its step and its lamp.
    box('dark', -1, 0.15, 1.5, 1, 1.7, 0.08), box('!glass', -1, 0.75, 1.545, 0.6, 0.9, 0.02), box('trim', -1, 1.95, 1.75, 1.4, 0.08, 0.6, { r: 0.08 }), box('pale', -1, 0.15, 1.8, 1.2, 0.08, 0.4),
    ball('!yellow', -1.8, 1.7, 1.6, 0.08),
    ...each([0.35, 1.45], (x) => [box('dark', x, 1, 1.5, 0.94, 0.94, 0.06), box('!glass', x, 1.07, 1.525, 0.8, 0.8, 0.03), box('dark', x, 1.45, 1.545, 0.8, 0.04, 0.02), box('dark', x, 1.07, 1.545, 0.04, 0.8, 0.02)]),
    ...each([-0.8, 0.5], (z) => box('!glass', 2.2, 1.07, z, 0.03, 0.8, 0.9)),
    // The plans.
    box('steel', 2, 0.15, 1.72, 0.06, 0.8, 0.06), box('white', 2, 0.9, 1.74, 0.7, 0.5, 0.04, { rx: -0.3 }), box('blue', 2, 1, 1.745, 0.5, 0.05, 0.04, { rx: -0.3 }),
];

export function SiteOffice({ tones }: LandmarkProps) {
    return <MergedSolids name="site-office" solids={SOLIDS} tones={tones} shadow="both" />;
}
