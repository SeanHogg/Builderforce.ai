/**
 * The test lab (Coverage; the design's `TESTLAB`, M:2706): a white block on a lit slab under a translucent green dome, with the
 * flasks on its roof showing through it.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { box, cyl, each, QUARTER, ring, slab, type LandmarkPart } from './landmarkKit';
import type { FigurePart } from './figurePart';
import { FigureParts } from './FigureParts';
import type { LandmarkProps } from './types';

export const DOME: readonly FigurePart[] = [{ shape: ['dome', 1.7, 40, 16], tone: 'green', at: [[0, 2.25, 0]], opacity: 0.4 }];

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('green', 4.9, 4.9, 0.15),
    box('white', 0, 0.15, 0, 4.2, 2, 4.2, { r: 0.5 }), box('!green', 0, 1.78, 0, 4.24, 0.07, 4.24, { r: 0.52 }), box('pale', 0, 2.15, 0, 4.3, 0.1, 4.3, { r: 0.54 }),
    ring('steel', 0, 2.27, 0, 1.7, 0.07, { rx: QUARTER }),
    // Under the dome: a bench and its flasks.
    cyl('dark', 0, 2.25, 0, 0.9, 0.2, 0.9, 32),
    cyl('!teal', 0, 2.45, 0, 0.34, 0.5, 0.1, 24), cyl('pale', 0, 2.95, 0, 0.1, 0.3, 0.1, 16),
    cyl('!violet', 0.55, 2.45, 0.2, 0.18, 0.4, 0.18, 20), cyl('!yellow', -0.5, 2.45, 0.3, 0.16, 0.55, 0.16, 20),
    box('dark', 0, 0.15, 2.09, 1, 1.4, 0.06), box('!glass', 0, 0.25, 2.12, 0.8, 1.2, 0.02), box('green', 0, 1.56, 2.2, 1.3, 0.08, 0.4),
    ...each([-1.3, 1.3], (x) => [box('dark', x, 0.7, 2.09, 0.9, 0.7, 0.05), box('!glass', x, 0.76, 2.11, 0.78, 0.58, 0.03)]),
];

export function TestLab({ tones: t }: LandmarkProps) {
    return <>
        <MergedSolids name="test-lab" solids={SOLIDS} tones={t} shadow="both" />
        <FigureParts parts={DOME} tones={t} />
    </>;
}
