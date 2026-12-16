/**
 * Knowledge (the Evermind brain; the design's `KNOWLEDGE`, M:2478-2483): a plinth, a glowing torus-knot brain that spins,
 * and six orbs in the agent palette orbiting it (M:3179). The orbs are one instanced draw.
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, type Mesh } from 'three';
import { IDLE, orbAt, useIdleLoop } from './idleLoop';
import { Part, placeInstances, useInstances, useShapeGeometry, type Shape } from './parts';
import { useWorldMaterial } from '../worldMaterial';
import type { LandmarkProps } from './types';

const ORB: Shape = ['sphere', 0.16, 12, 8];
const BRAIN_SURFACE = { roughness: 0.35, emissiveIntensity: 0.45 } as const;

export function Knowledge({ tones: t, motion }: LandmarkProps) {
    const brain = useRef<Mesh>(null);
    // A white base, so each orb's instance colour shows as it is.
    const orbs = useInstances(useShapeGeometry(ORB), useWorldMaterial(undefined, { emissive: t.white, emissiveIntensity: 0.15 }), IDLE.orbCount);
    const rest = useMemo(() => Array.from({ length: IDLE.orbCount }, (_, i) => orbAt(0, i)), []);
    useLayoutEffect(() => {
        const teal = new Color(t.teal), violet = new Color(t.violet);
        for (let i = 0; i < IDLE.orbCount; i++) orbs.setColorAt(i, i % 2 ? teal : violet);
        if (orbs.instanceColor) orbs.instanceColor.needsUpdate = true;
        placeInstances(orbs, rest);
    }, [orbs, rest, t.teal, t.violet]);
    useIdleLoop(motion ? (now, dt) => {
        if (brain.current) {
            brain.current.rotation.y += dt * IDLE.brainSpinY;
            brain.current.rotation.x += dt * IDLE.brainSpinX;
        }
        placeInstances(orbs, rest.map((_, i) => orbAt(now, i)));
    } : null);
    return <>
        <Part shape={['cyl', 1.3, 1.5, 0.9]} color={t.trim} at={[0, 0.45, 0]} />
        <Part meshRef={brain} shape={['knot', 0.75, 0.24, 96, 12]} color={t.blue} at={[0, IDLE.brainY, 0]}
            surface={{ ...BRAIN_SURFACE, emissive: t.blue }} />
        <primitive object={orbs} castShadow />
    </>;
}
