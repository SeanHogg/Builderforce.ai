/**
 * A 3D model (`model3d`) on its plinth (M:1599-1603, M:2711): its own file (`PlinthModel`), or for one that has none the delivery
 * drone, hovering and turning (M:3627).
 */

import { useRef } from 'react';
import type { Group } from 'three';
import { useIdleLoop } from '../idleLoop';
import type { FigurePart } from './figurePart';
import { FigureParts } from './FigureParts';
import { Plinth, PLINTH_TOP } from './parts';
import type { LandmarkProps } from './types';

const CORNERS = [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const;

/** The drone's parts round its own middle. */
export const DRONE: readonly FigurePart[] = [
    { shape: ['rounded', 0.95, 0.24, 0.8, 0.24], tone: 'yellow', at: [[0, 0, 0]] },
    // The canopy and the belly, and the two lights in front.
    { shape: ['rounded', 0.62, 0.12, 0.5, 0.2], tone: 'dark', at: [[0, 0.17, 0], [0, -0.17, 0]] },
    { shape: ['sphere', 0.07, 16, 12], tone: 'glass', at: [[-0.2, 0, 0.4], [0.2, 0, 0.4]], glow: 0.8, shadowless: true },
    { shape: ['box', 0.7, 0.06, 0.12], tone: 'dark', at: CORNERS.map(([x, z]) => [x * 0.6, 0.05, z * 0.6]), yaw: CORNERS.map(([x, z]) => Math.atan2(z, x)) },
    { shape: ['cyl', 0.07, 0.09, 0.2, 16], tone: 'steel', at: CORNERS.map(([x, z]) => [x, 0.1, z]) },
    { shape: ['cyl', 0.38, 0.38, 0.02, 32], tone: 'pale', at: CORNERS.map(([x, z]) => [x, 0.2, z]), opacity: 0.45 },
    { shape: ['box', 0.06, 0.06, 0.9], tone: 'steel', at: [[-0.36, -0.36, 0], [0.36, -0.36, 0]] },
];

/** The drone's idle motion: its rest height, bob and turn (the design's rates, M:3627). */
export const DRONE_IDLE = { droneY: 1.9, droneBob: 0.12, droneBobRate: 2, droneSpin: 0.6 } as const;

/** The drone's height over its plinth at `now` seconds. */
export function droneHeight(now: number): number {
    return DRONE_IDLE.droneY + Math.sin(now * DRONE_IDLE.droneBobRate) * DRONE_IDLE.droneBob;
}

export function ModelPlinth({ tones, motion, standing }: LandmarkProps) {
    return <>
        <Plinth rim="yellow" tones={tones} />
        {standing ? <group position={[0, PLINTH_TOP, 0]}>{standing}</group> : <Drone tones={tones} motion={motion} />}
    </>;
}

function Drone({ tones: t, motion }: Pick<LandmarkProps, 'tones' | 'motion'>) {
    const drone = useRef<Group>(null);
    useIdleLoop(motion ? (now, dt) => {
        if (!drone.current) return;
        drone.current.rotation.y += dt * DRONE_IDLE.droneSpin;
        drone.current.position.y = droneHeight(now);
    } : null);
    return <group ref={drone} position={[0, DRONE_IDLE.droneY, 0]}>
        <FigureParts parts={DRONE} tones={t} />
    </group>;
}
