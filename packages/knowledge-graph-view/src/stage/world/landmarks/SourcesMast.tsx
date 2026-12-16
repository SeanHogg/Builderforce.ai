/**
 * The sources mast (the workforce's data sources; the design's `SOURCES`, M:1593-1597): a pole, a tilted dish and a green
 * light on top that blinks while an agent reads there (M:3626) and stays dim otherwise.
 */

import { useLayoutEffect, useRef } from 'react';
import type { Mesh, MeshStandardMaterial } from 'three';
import { sourcesLit, useIdleLoop } from './idleLoop';
import { Part } from './parts';
import type { LandmarkProps } from './types';

/** The light's glow when lit and when dim. */
export const SOURCES_GLOW = { lit: 1, dim: 0.08 } as const;

function glow(light: Mesh | null, lit: boolean) {
    if (light) (light.material as MeshStandardMaterial).emissiveIntensity = lit ? SOURCES_GLOW.lit : SOURCES_GLOW.dim;
}

export function SourcesMast({ tones: t, motion, busy }: LandmarkProps) {
    const light = useRef<Mesh>(null);
    // The rest state (and the steady state without motion): lit while read, dim otherwise.
    useLayoutEffect(() => glow(light.current, sourcesLit(0, busy, false)), [busy, t.green]);
    useIdleLoop(motion && busy ? (now) => glow(light.current, sourcesLit(now, true, true)) : null);
    return <>
        <Part shape={['cyl', 0.12, 0.18, 5]} color={t.steel} at={[0, 2.5, 0]} />
        <Part shape={['cyl', 1.1, 0.2, 0.3]} color={t.pale} at={[0.4, 4.2, 0]} rotation={[0, 0, -0.9]} />
        <Part meshRef={light} shape={['sphere', 0.2, 12, 8]} color={t.green} at={[0, 5.2, 0]} surface={{ emissive: t.green }} shadow="none" />
    </>;
}
