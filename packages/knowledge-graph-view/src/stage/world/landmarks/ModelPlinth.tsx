/**
 * A 3D model (`model3d`) on its plinth (M:1599-1603, M:2711): its own file (`PlinthModel`), or for one that has none the delivery
 * drone, hovering and turning (M:3627).
 */

import { useRef } from 'react';
import type { Group } from 'three';
import { useIdleLoop } from '../idleLoop';
import { Part, Plinth, PLINTH_TOP, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const CORNERS = [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const;
const ARMS: Triple[] = CORNERS.map(([x, z]) => [x * 0.6, 0.05, z * 0.6]);
const ARM_YAW = CORNERS.map(([x, z]) => Math.atan2(z, x));
const ROTORS: Triple[] = CORNERS.map(([x, z]) => [x, 0.2, z]);
const ROTOR_BLUR = { transparent: true, opacity: 0.6 } as const;

/** The drone's idle motion: its rest height, bob and turn (the design's rates, M:3627). */
export const DRONE_IDLE = { droneY: 1.9, droneBob: 0.12, droneBobRate: 2, droneSpin: 0.6 } as const;

/** The drone's height over its plinth at `now` seconds. */
export function droneHeight(now: number): number {
    return DRONE_IDLE.droneY + Math.sin(now * DRONE_IDLE.droneBobRate) * DRONE_IDLE.droneBob;
}

export function ModelPlinth({ tones, motion, standing }: LandmarkProps) {
    return <>
        <Plinth color={tones.plinth} />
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
        <Part shape={['box', 1, 0.3, 1]} color={t.yellow} />
        <Repeat shape={['box', 0.7, 0.06, 0.12]} color={t.dark} at={ARMS} yaw={ARM_YAW} />
        <Repeat shape={['cyl', 0.38, 0.38, 0.03]} color={t.dark} at={ROTORS} surface={ROTOR_BLUR} />
    </group>;
}
