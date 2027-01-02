/** A 3D world (`world`) on its plinth (M:1599-1603, M:2712): a faceted globe that turns (M:2851). */

import { useRef } from 'react';
import type { Mesh } from 'three';
import { useIdleLoop } from '../idleLoop';
import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import { Part, Plinth } from './parts';
import type { LandmarkProps } from './types';

const GLOBE_FACETS = { flatShading: true } as const;
export const GLOBE: Shape = ['ico', 0.9, 1];
export const GLOBE_AT: Triple = [0, 2.1, 0];
/** The globe's turn rate (radians per second; the design's, M:2851). */
const GLOBE_SPIN = 0.4;

export function GlobePlinth({ tones: t, motion }: LandmarkProps) {
    const globe = useRef<Mesh>(null);
    useIdleLoop(motion ? (_now, dt) => {
        if (globe.current) globe.current.rotation.y += dt * GLOBE_SPIN;
    } : null);
    return <>
        <Plinth rim="green" tones={t} />
        <Part meshRef={globe} shape={GLOBE} color={t.green} at={GLOBE_AT} surface={GLOBE_FACETS} />
    </>;
}
