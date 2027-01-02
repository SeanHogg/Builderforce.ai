/**
 * The sources mast (the workforce's data sources; the design's `SOURCES`, M:1593-1597): a pole with its dishes and a green
 * light on top that blinks while an agent reads there (M:3626) and stays dim otherwise.
 */

import { useLayoutEffect, useRef } from 'react';
import type { Mesh, MeshStandardMaterial } from 'three';
import { useIdleLoop } from '../idleLoop';
import { MergedSolids } from '../solids/MergedSolids';
import { Part } from './parts';
import { box, cyl, each, slab, type LandmarkPart } from './landmarkKit';
import type { LandmarkProps } from './types';

/** The light's glow when lit and when dim. */
export const SOURCES_GLOW = { lit: 1, dim: 0.08 } as const;
/** The light's blink rate while read (the design's, M:3626). */
const BLINK_RATE = 10;

/** The sources light is on: an agent reads there and the blink is in its lit half. Without motion it stays on while read. */
export function sourcesLit(now: number, busy: boolean, motion: boolean): boolean {
    return busy && (!motion || Math.sin(now * BLINK_RATE) > 0);
}

function glow(light: Mesh | null, lit: boolean) {
    if (light) (light.material as MeshStandardMaterial).emissiveIntensity = lit ? SOURCES_GLOW.lit : SOURCES_GLOW.dim;
}

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('green', 2, 2, 0.15),
    cyl('dark', 0, 0.15, 0, 0.45, 0.2, 0.3, 28), cyl('steel', 0, 0.35, 0, 0.18, 4.65, 0.1, 20), ...each([1.2, 2.2, 3.2], (y) => cyl('dark', 0, y, 0, 0.2, 0.1, 0.2, 20)),
    // The dish on its arm, with the feed in front of it, and a smaller one lower down.
    cyl('pale', 0.2, 4, 0, 0.16, 0.34, 1.1, 40, { rz: -0.9 }), cyl('steel', 0.42, 4.17, 0, 0.9, 0.02, 0.9, 40, { rz: -0.9 }), cyl('dark', 0.3, 4.1, 0, 0.04, 0.95, 0.03, 10, { rz: -0.9 }), cyl('!green', 1, 4.66, 0, 0.09, 0.12, 0.09, 16, { rz: -0.9 }),
    cyl('pale', -0.16, 2.6, 0, 0.08, 0.16, 0.5, 32, { rz: 1.1 }), cyl('dark', -0.2, 2.62, 0, 0.03, 0.45, 0.02, 10, { rz: 1.1 }),
    box('cabinet', 0.55, 0.15, 0.4, 0.46, 0.7, 0.4, { r: 0.05 }), box('!teal', 0.55, 0.6, 0.605, 0.3, 0.05, 0.02),
];

export function SourcesMast({ tones: t, motion, busy }: LandmarkProps) {
    const light = useRef<Mesh>(null);
    // The rest state (and the steady state without motion): lit while read, dim otherwise.
    useLayoutEffect(() => glow(light.current, sourcesLit(0, busy, false)), [busy, t.green]);
    useIdleLoop(motion && busy ? (now) => glow(light.current, sourcesLit(now, true, true)) : null);
    return <>
        <MergedSolids name="sources-mast" solids={SOLIDS} tones={t} shadow="both" />
        <Part meshRef={light} shape={['sphere', 0.2, 12, 8]} color={t.green} at={[0, 5.2, 0]} surface={{ emissive: t.green }} shadow="none" />
    </>;
}
