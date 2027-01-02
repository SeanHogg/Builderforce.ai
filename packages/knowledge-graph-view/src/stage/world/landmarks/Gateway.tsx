/**
 * The gateway (one gate per endpoint; the design's `GATEWAY`, M:2707): four posts on lit feet under a long blue beam, and in each of
 * the three gates between them its light bar and its reader.
 */

import { MergedSolids } from '../solids/MergedSolids';
import { ball, box, each, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

export const SOLIDS: readonly LandmarkPart[] = [
    ...each([-4.5, -1.5, 1.5, 4.5], (z) => [
        box('dark', 0, 0, z, 1, 0.16, 1, { r: 0.18 }), box('!blue', 0, 0.16, z, 0.84, 0.04, 0.84, { r: 0.14 }),
        box('trim', 0, 0.2, z, 0.6, 3, 0.6, { r: 0.12 }), box('steel', 0, 1, z, 0.66, 0.08, 0.66, { r: 0.13 }), box('!blue', 0.3, 1.3, z, 0.03, 1.5, 0.08), box('!blue', -0.3, 1.3, z, 0.03, 1.5, 0.08),
    ]),
    box('blue', 0, 3.2, 0, 0.8, 0.5, 9.8, { r: 0.16 }), box('dark', 0, 3.7, 0, 0.6, 0.06, 9.5, { r: 0.12 }), box('!glass', 0, 3.17, 0, 0.3, 0.04, 9.2),
    ...each([-3, 0, 3], (z) => [
        box('dark', 0, 3.28, z, 0.9, 0.34, 1.3, { r: 0.08 }), box('!green', 0.45, 3.4, z, 0.02, 0.1, 0.9), box('!green', -0.45, 3.4, z, 0.02, 0.1, 0.9),
        box('slate', 0, 0, z, 0.7, 0.04, 2.1), box('pale', 0, 0.04, z + 0.95, 0.24, 0.9, 0.2, { r: 0.05 }), ball('!green', 0, 1, z + 0.95, 0.08),
    ]),
];

export function Gateway({ tones }: LandmarkProps) {
    return <MergedSolids name="gateway" solids={SOLIDS} tones={tones} shadow="both" />;
}
