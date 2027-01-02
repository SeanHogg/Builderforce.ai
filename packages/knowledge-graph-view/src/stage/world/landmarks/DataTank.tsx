/** The data tank (the database; the design's `DATA`, M:2484-2487): a steel cylinder with three lit rings, a lid, its gauge and a ladder. */

import { MergedSolids } from '../solids/MergedSolids';
import type { FigurePart } from './figurePart';
import { FigureParts } from './FigureParts';
import { box, cyl, each, SIDES, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

export const SOLIDS: readonly LandmarkPart[] = [
    cyl('dark', 0, 0, 0, 2.5, 0.1, 2.46, 48), cyl('!blue', 0, 0.1, 0, 2.4, 0.04, 2.4, 48),
    ...each([0.7, 1.6, 2.5], (y) => [cyl('blue', 0, y - 0.08, 0, 2.05, 0.16, 2.05, 48), cyl('!blue', 0, y - 0.02, 0, 2.06, 0.04, 2.06, 48)]),
    cyl('pale', 0, 3.2, 0, 1.96, 0.1, 1.9, 48), cyl('steel', 0, 3.3, 0, 1.2, 0.14, 1, 40), cyl('dark', 0, 3.44, 0, 0.35, 0.16, 0.35, 24), cyl('!teal', 0, 3.6, 0, 0.2, 0.05, 0.2, 20),
    // The level gauge and the ladder to the south.
    box('dark', -0.7, 0.35, 1.9, 0.34, 2.5, 0.14, { ry: -0.35 }), box('!teal', -0.72, 0.45, 1.96, 0.16, 1.6, 0.08, { ry: -0.35 }),
    ...each(SIDES, (side) => box('pale', 0.75 + side * 0.2, 0.14, 1.98, 0.05, 3.2, 0.05)), ...each(Array.from({ length: 9 }, (_, i) => 0.4 + i * 0.33), (y) => box('pale', 0.75, y, 1.98, 0.4, 0.04, 0.04)),
];
export const TANK: readonly FigurePart[] = [{ shape: ['cyl', 2, 2, 3.2, 32], tone: 'tank', at: [[0, 1.6, 0]], metalness: 0.4, roughness: 0.4 }];

export function DataTank({ tones: t }: LandmarkProps) {
    return <>
        <FigureParts parts={TANK} tones={t} />
        <MergedSolids name="data-tank" solids={SOLIDS} tones={t} shadow="both" />
    </>;
}
