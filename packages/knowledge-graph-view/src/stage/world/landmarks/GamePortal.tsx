/** The game portal (a playable build; the design's `GAME`, M:1604-1608): a glowing violet arch over a translucent portal, on a lit slab. */

import { MergedSolids } from '../solids/MergedSolids';
import type { FigurePart } from './figurePart';
import { FigureParts } from './FigureParts';
import { box, cyl, each, SIDES, slab, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('violet', 4.4, 1.9, 0.12), box('pale', 0, 0.12, 0.72, 2.2, 0.06, 0.4, { r: 0.1 }),
    ...each(SIDES, (side) => [cyl('dark', side * 1.6, 0.1, 0, 0.46, 0.34, 0.38, 28), cyl('!violet', side * 1.6, 0.44, 0, 0.36, 0.05, 0.36, 28)]),
    // The play sign in front of it.
    cyl('steel', 1.75, 0.12, 0.66, 0.05, 0.5, 0.05, 12), box('dark', 1.75, 0.6, 0.66, 0.5, 0.36, 0.08, { r: 0.03 }), cyl('!teal', 1.68, 0.78, 0.71, 0.13, 0.22, 0.001, 3, { rz: -Math.PI / 2 }),
];

/** The arch, and the portal in it. */
export const PORTAL: readonly FigurePart[] = [
    { shape: ['torus', 1.6, 0.28, 12, 40, Math.PI], tone: 'violet', at: [[0, 0.1, 0]], glow: 0.25 },
    { shape: ['halfDisc', 1.35, 32], tone: 'violet', at: [[0, 0.1, 0]], opacity: 0.45, twoSided: true },
];

export function GamePortal({ tones: t }: LandmarkProps) {
    return <>
        <MergedSolids name="game-portal" solids={SOLIDS} tones={t} shadow="both" />
        <FigureParts parts={PORTAL} tones={t} />
    </>;
}
