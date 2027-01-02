/**
 * The broadcast tower (Social accounts: the connected social accounts the user publishes to): a slim three-legged lattice
 * mast with two dishes on a lit slab, a glowing beacon on top, three signal rings round the upper mast that pulse and rise while the idle
 * loop runs (rest pose otherwise), and two speech bubbles floating beside it. The beacon brightens while an agent is here.
 */

import { useLayoutEffect, useRef } from 'react';
import type { Mesh } from 'three';
import { useIdleLoop } from '../idleLoop';
import { MergedSolids } from '../solids/MergedSolids';
import { Part } from './parts';
import { ball, box, cyl, each, QUARTER, slab, type LandmarkPart } from './landmarkKit';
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
const LEG_ANGLES = [0, 1, 2].map((i) => i * TURN);
const BRACE_LEVELS = [0.7, 1.1, 1.5, 1.9, 2.3, 2.7, 3.1, 3.5, 3.9];
export const RING: Shape = ['torus', SIGNAL.radius, SIGNAL.tube, 8, 32];
export const RING_FLAT: Triple = [Math.PI / 2, 0, 0];

export const SOLIDS: readonly LandmarkPart[] = [
    ...slab('violet', 2.4, 2, TOWER.baseHeight),
    // The transmitter at the mast's foot, its lights to the south.
    box('steel', 0.78, TOWER.baseHeight, 0.3, 0.5, 0.7, 0.45, { r: 0.06 }), box('dark', 0.78, TOWER.baseHeight + 0.1, 0.53, 0.38, 0.48, 0.02),
    ...each([0, 1, 2], (i) => box(i ? '!teal' : '!green', 0.78, TOWER.baseHeight + 0.18 + i * 0.13, 0.545, 0.24 - i * 0.05, 0.05, 0.02)),
    ...each(LEG_ANGLES, (a) => [
        cyl('pale', Math.cos(a) * TOWER.legRadius, TOWER.baseHeight, Math.sin(a) * TOWER.legRadius, 0.05, LEG_HEIGHT, 0.04, 10),
        cyl('dark', Math.cos(a) * TOWER.legRadius, TOWER.baseHeight, Math.sin(a) * TOWER.legRadius, 0.1, 0.08, 0.1, 14),
    ]),
    // Each brace spans two neighbouring legs: its middle is at the side's mid-angle, turned along that side. They lean to and fro.
    ...each(BRACE_LEVELS, (y, level) => LEG_ANGLES.map((leg) => {
        const a = leg + TURN / 2, reach = TOWER.legRadius * 0.5;
        return box(level % 2 ? 'violet' : 'steel', Math.cos(a) * reach, y, Math.sin(a) * reach, TOWER.legRadius * Math.sqrt(3), 0.035, 0.035, { ry: -(a + QUARTER), rz: level % 2 ? 0.5 : -0.5 });
    })),
    // Two dishes, facing away from each other, and the platform under the beacon.
    ...each([{ y: 2.1, side: 1 }, { y: 1.45, side: -1 }], ({ y, side }) => [
        cyl('white', side * 0.3, y, 0.12, 0.08, 0.16, 0.36, 28, { rz: -side * 1.2 }), cyl('!teal', side * 0.36, y + 0.02, 0.12, 0.03, 0.26, 0.03, 10, { rz: -side * 1.2 }),
    ]),
    cyl('dark', 0, TOWER.legTop, 0, 0.3, 0.06, 0.34, 20), cyl('violet', 0, TOWER.legTop + 0.06, 0, 0.34, 0.05, 0.34, 20),
    // The bubbles: a tail that points down and in, and three dots of text.
    ...each(BUBBLES.at, ([x, y, z]) => [
        ball('white', x, y, z, BUBBLES.radius),
        cyl('white', x - Math.sign(x) * 0.18, y - BUBBLES.radius - BUBBLES.tail + 0.16, z, 0.01, BUBBLES.tail, 0.15, 14, { rz: -Math.sign(x) * 0.4 }),
        ...[-1, 0, 1].map((i) => ball('blue', x + i * 0.15, y, z + Math.sqrt(BUBBLES.radius ** 2 - (i * 0.15) ** 2), 0.05)),
    ]),
];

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
        <MergedSolids name="broadcast-tower" solids={SOLIDS} tones={t} shadow="both" />
        <Part shape={['sphere', TOWER.beaconRadius, 16, 12]} color={t.violet} at={[0, TOWER.beaconY, 0]}
            surface={{ emissive: t.violet, emissiveIntensity: busy ? 1 : 0.45 }} shadow="none" />
        {SIGNAL.restY.map((y, i) => (
            <Part key={i} meshRef={(mesh) => { rings.current[i] = mesh; }} shape={RING} color={t.teal} at={[0, y, 0]}
                rotation={RING_FLAT} surface={{ emissive: t.teal, emissiveIntensity: 0.5 }} shadow="none" />
        ))}
    </>;
}
