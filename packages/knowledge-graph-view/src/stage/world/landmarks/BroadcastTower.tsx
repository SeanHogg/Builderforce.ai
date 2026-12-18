/**
 * The broadcast tower (Social accounts: the connected social accounts the user publishes to): a slim three-legged lattice
 * mast on a small base, a glowing beacon on top, three signal rings round the upper mast that pulse and rise while the idle
 * loop runs (rest pose otherwise), and two speech bubbles floating beside it. The beacon brightens while an agent is here.
 */

import { useLayoutEffect, useRef } from 'react';
import type { Mesh } from 'three';
import { useIdleLoop } from '../idleLoop';
import { Part, Repeat } from './parts';
import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** The mast's measures (mockup units, ground at y = 0). */
export const TOWER = {
    baseHeight: 0.3, legRadius: 0.25, legTop: 4.2, beaconY: 4.55, beaconRadius: 0.25,
} as const;

/** The signal rings: rest heights, size, and how far they rise and swell at the top of a pulse. */
export const SIGNAL = {
    restY: [3.0, 3.5, 4.0], radius: 0.5, tube: 0.04, rise: 0.25, swell: 0.3, rate: 1.6,
} as const;

/** The speech bubbles: where each floats, its size, and its tail's drop below it. */
export const BUBBLES = { at: [[1.4, 3.6, 0.6], [-1.3, 2.8, -0.7]] as readonly Triple[], radius: 0.35, tail: 0.35 } as const;

/** A ring's height and scale at `now` seconds; each ring pulses at its own rate, so all rest together at t = 0. */
export function signalRing(now: number, i: number): { y: number; scale: number } {
    const pulse = (1 - Math.cos(now * SIGNAL.rate * (1 + i * 0.25))) / 2;
    return { y: SIGNAL.restY[i] + pulse * SIGNAL.rise, scale: 1 + pulse * SIGNAL.swell };
}

const TURN = (Math.PI * 2) / 3;
const LEG_HEIGHT = TOWER.legTop - TOWER.baseHeight;
const LEGS: Triple[] = [0, 1, 2].map((i) => [Math.cos(i * TURN) * TOWER.legRadius, TOWER.baseHeight + LEG_HEIGHT / 2, Math.sin(i * TURN) * TOWER.legRadius]);
const BRACE_LEVELS = [0.9, 1.7, 2.5, 3.3, 4.1];
/** Each brace spans two neighbouring legs: its middle sits at the side's mid-angle, turned along that side. */
const BRACE_ANGLES = [0, 1, 2].map((i) => i * TURN + TURN / 2);
const BRACES: Triple[] = BRACE_LEVELS.flatMap((y) => BRACE_ANGLES.map((a): Triple => [Math.cos(a) * TOWER.legRadius * 0.5, y, Math.sin(a) * TOWER.legRadius * 0.5]));
const BRACE_YAW = BRACE_LEVELS.flatMap(() => BRACE_ANGLES.map((a) => -(a + Math.PI / 2)));
const LEG: Shape = ['cyl', 0.05, 0.05, LEG_HEIGHT, 8];
const BRACE: Shape = ['box', TOWER.legRadius * Math.sqrt(3), 0.04, 0.04];
const RING: Shape = ['torus', SIGNAL.radius, SIGNAL.tube, 8, 32];
const RING_FLAT: Triple = [Math.PI / 2, 0, 0];
const BUBBLE: Shape = ['sphere', BUBBLES.radius, 16, 12];
const TAIL: Shape = ['cone', 0.14, BUBBLES.tail, 12];
/** Each tail points down and out of its bubble. */
const TAILS = BUBBLES.at.map(([x, y, z]): { at: Triple; rotation: Triple } => ({
    at: [x - Math.sign(x) * 0.12, y - BUBBLES.radius - BUBBLES.tail / 2 + 0.08, z],
    rotation: [0, 0, Math.PI - Math.sign(x) * 0.4],
}));

export function BroadcastTower({ tones: t, motion, busy }: LandmarkProps) {
    const rings = useRef<(Mesh | null)[]>([]);
    const pose = (now: number) => rings.current.forEach((ring, i) => {
        if (!ring) return;
        const { y, scale } = signalRing(now, i);
        ring.position.y = y;
        ring.scale.setScalar(scale);
    });
    // Motion off (or reduced motion): settle back to the rest pose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useLayoutEffect(() => { if (!motion) pose(0); }, [motion]);
    useIdleLoop(motion ? pose : null);
    return <>
        <Part shape={['box', 1.4, TOWER.baseHeight, 1.4]} color={t.trim} at={[0, TOWER.baseHeight / 2, 0]} />
        <Repeat shape={LEG} color={t.steel} at={LEGS} />
        <Repeat shape={BRACE} color={t.steel} at={BRACES} yaw={BRACE_YAW} />
        <Part shape={['cyl', 0.32, 0.32, 0.1, 12]} color={t.dark} at={[0, TOWER.legTop + 0.05, 0]} />
        <Part shape={['sphere', TOWER.beaconRadius, 16, 12]} color={t.violet} at={[0, TOWER.beaconY, 0]}
            surface={{ emissive: t.violet, emissiveIntensity: busy ? 1 : 0.45 }} shadow="none" />
        {SIGNAL.restY.map((y, i) => (
            <Part key={i} meshRef={(mesh) => { rings.current[i] = mesh; }} shape={RING} color={t.teal} at={[0, y, 0]}
                rotation={RING_FLAT} surface={{ emissive: t.teal, emissiveIntensity: 0.5 }} shadow="none" />
        ))}
        <Repeat shape={BUBBLE} color={t.white} at={BUBBLES.at} />
        {TAILS.map(({ at, rotation }, i) => <Part key={i} shape={TAIL} color={t.white} at={at} rotation={rotation} />)}
    </>;
}
