/**
 * The server depot (the upload queue; the design's `DEPOT`, M:2705): slate walls with lit ribs, a dark roof with its vents, the
 * loading door and the dock in front of it. The courier and its crates are construction scenery (`world/construction`).
 */

import { MergedSolids } from '../solids/MergedSolids';
import { box, cyl, each, lights, SIDES, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

export const SOLIDS: readonly LandmarkPart[] = [
    box('dark', 0, 0, 0, 6.3, 0.1, 4.7, { r: 0.24 }), box('!blue', 0, 0.1, 0, 6.24, 0.05, 4.64, { r: 0.24 }),
    box('body', 0, 0.15, 0, 6, 3.25, 4.4, { r: 0.2 }),
    ...each([-2.4, -1.2, 0, 1.2, 2.4], (x) => box('slate', x, 0.15, 2.2, 0.14, 3.1, 0.08)),
    box('slate', 0, 3.38, 0, 6.3, 0.25, 4.7, { r: 0.26 }), box('dark', 0, 3.63, 0, 5.8, 0.08, 4.2, { r: 0.2 }),
    ...each([-1.6, 0.2], (x) => [box('pale', x, 3.71, 0.3, 1.3, 0.36, 1.3, { r: 0.1 }), cyl('dark', x, 4.07, 0.3, 0.45, 0.05, 0.45, 28)]),
    cyl('steel', 2.3, 3.71, -1.2, 0.04, 0.8, 0.02, 8),
    // The south wall: racks behind glass.
    ...each([-1.8, -0.6, 0.6, 1.8], (x) => [box('cabinet', x, 0.7, 2.19, 0.84, 1.9, 0.06, { r: 0.02 }), ...lights('!blue', '!green', x, 0.9, 2.23, 5, 6)]),
    // The loading door to the north, with its lintel light, and the dock.
    box('dark', 0, 0, -2.22, 2.4, 2.2, 0.06), ...each([0.5, 1, 1.5], (y) => box('slate', 0, y, -2.26, 2.3, 0.04, 0.03)), box('!yellow', 0, 2.26, -2.24, 2.4, 0.08, 0.06),
    box('trim', 0, 0, -3, 4.4, 0.3, 1.6, { r: 0.1 }), ...each(SIDES, (side) => box('yellow', side * 2.1, 0.3, -3, 0.1, 0.02, 1.4)),
    ...each(SIDES, (side) => cyl('yellow', side * 1.5, 0.3, -2.42, 0.07, 0.6, 0.07, 14)),
];

export function ServerDepot({ tones }: LandmarkProps) {
    return <MergedSolids name="server-depot" solids={SOLIDS} tones={tones} shadow="both" />;
}
