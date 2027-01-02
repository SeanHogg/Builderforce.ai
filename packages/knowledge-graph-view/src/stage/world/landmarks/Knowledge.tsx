/**
 * Knowledge (the Evermind brain; the design's `KNOWLEDGE`, M:2478-2483): the lit plinth the creations stand on too, a glowing torus-knot brain that spins,
 * and six orbs in the agent palette orbiting it (M:3179). The orbs are one instanced draw.
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, type Mesh } from 'three';
import { useIdleLoop } from '../idleLoop';
import { Part, Plinth, placeInstances, useInstances } from './parts';
import { useShapeGeometry, type Shape } from '../worldShapes';
import { useWorldMaterial } from '../worldMaterial';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

export const ORB: Shape = ['sphere', 0.16, 12, 8];
export const BRAIN: Shape = ['knot', 0.75, 0.24, 96, 12];
const BRAIN_SURFACE = { roughness: 0.35, emissiveIntensity: 0.45 } as const;

/** The brain's spin and its orbs' orbit (the design's rates, M:3179). */
export const KNOWLEDGE_IDLE = {
    brainY: 2.3, brainSpinY: 0.5, brainSpinX: 0.2,
    orbRadius: 1.9, orbRise: 0.5, orbRate: 0.6, orbCount: 6,
} as const;

/** Where the `i`th knowledge orb is at `now` seconds, in the brain's group. */
export function orbAt(now: number, i: number): Triple {
    const { orbRate, orbCount, orbRadius, brainY, orbRise } = KNOWLEDGE_IDLE;
    const angle = now * orbRate + i * ((Math.PI * 2) / orbCount);
    return [Math.cos(angle) * orbRadius, brainY + Math.sin(angle * 1.7 + i) * orbRise, Math.sin(angle) * orbRadius];
}

export function Knowledge({ tones: t, motion }: LandmarkProps) {
    const brain = useRef<Mesh>(null);
    // A white base, so each orb's instance colour shows as it is.
    const orbs = useInstances(useShapeGeometry(ORB), useWorldMaterial(undefined, { emissive: t.white, emissiveIntensity: 0.15 }), KNOWLEDGE_IDLE.orbCount);
    const rest = useMemo(() => Array.from({ length: KNOWLEDGE_IDLE.orbCount }, (_, i) => orbAt(0, i)), []);
    useLayoutEffect(() => {
        const teal = new Color(t.teal), violet = new Color(t.violet);
        for (let i = 0; i < KNOWLEDGE_IDLE.orbCount; i++) orbs.setColorAt(i, i % 2 ? teal : violet);
        if (orbs.instanceColor) orbs.instanceColor.needsUpdate = true;
        placeInstances(orbs, rest);
    }, [orbs, rest, t.teal, t.violet]);
    useIdleLoop(motion ? (now, dt) => {
        if (brain.current) {
            brain.current.rotation.y += dt * KNOWLEDGE_IDLE.brainSpinY;
            brain.current.rotation.x += dt * KNOWLEDGE_IDLE.brainSpinX;
        }
        placeInstances(orbs, rest.map((_, i) => orbAt(now, i)));
    } : null);
    return <>
        <Plinth rim="teal" tones={t} />
        <Part meshRef={brain} shape={BRAIN} color={t.blue} at={[0, KNOWLEDGE_IDLE.brainY, 0]}
            surface={{ ...BRAIN_SURFACE, emissive: t.blue }} />
        <primitive object={orbs} castShadow />
    </>;
}
