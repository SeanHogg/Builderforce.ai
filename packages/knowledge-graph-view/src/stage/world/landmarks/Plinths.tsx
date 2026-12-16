/**
 * The 3D creations on their plinths (M:1599-1603, M:2711-2712): a 3D model (the delivery drone) that hovers and turns
 * (M:3627), a 3D scene (a cube and a sphere), and a 3D world (a faceted globe that turns, M:2851).
 */

import { useRef } from 'react';
import type { Group, Mesh } from 'three';
import { IDLE, droneHeight, useIdleLoop } from './idleLoop';
import { Part, Plinth, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const CORNERS = [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const;
const ARMS: Triple[] = CORNERS.map(([x, z]) => [x * 0.6, 0.05, z * 0.6]);
const ARM_YAW = CORNERS.map(([x, z]) => Math.atan2(z, x));
const ROTORS: Triple[] = CORNERS.map(([x, z]) => [x, 0.2, z]);
const ROTOR_BLUR = { transparent: true, opacity: 0.6 } as const;

/** A 3D model (`model3d`): the drone over its plinth. */
export function ModelPlinth({ tones: t, motion }: LandmarkProps) {
    const drone = useRef<Group>(null);
    useIdleLoop(motion ? (now, dt) => {
        if (!drone.current) return;
        drone.current.rotation.y += dt * IDLE.droneSpin;
        drone.current.position.y = droneHeight(now);
    } : null);
    return <>
        <Plinth color={t.trim} />
        <group ref={drone} position={[0, IDLE.droneY, 0]}>
            <Part shape={['box', 1, 0.3, 1]} color={t.yellow} />
            <Repeat shape={['box', 0.7, 0.06, 0.12]} color={t.dark} at={ARMS} yaw={ARM_YAW} />
            <Repeat shape={['cyl', 0.38, 0.38, 0.03]} color={t.dark} at={ROTORS} surface={ROTOR_BLUR} />
        </group>
    </>;
}

/** A 3D scene (`scene3d`): a cube and a sphere on the plinth. */
export function ScenePlinth({ tones: t }: LandmarkProps) {
    return <>
        <Plinth color={t.trim} />
        <Part shape={['box', 0.9, 0.9, 0.9]} color={t.teal} at={[-0.3, 1.45, 0]} />
        <Part shape={['sphere', 0.45, 16, 12]} color={t.orange} at={[0.55, 1.45, 0.2]} />
    </>;
}

const GLOBE_FACETS = { flatShading: true } as const;

/** A 3D world (`world`): a faceted globe turning over the plinth. */
export function GlobePlinth({ tones: t, motion }: LandmarkProps) {
    const globe = useRef<Mesh>(null);
    useIdleLoop(motion ? (_now, dt) => {
        if (globe.current) globe.current.rotation.y += dt * IDLE.globeSpin;
    } : null);
    return <>
        <Plinth color={t.trim} />
        <Part meshRef={globe} shape={['ico', 0.9, 1]} color={t.green} at={[0, 2.1, 0]} surface={GLOBE_FACETS} />
    </>;
}
