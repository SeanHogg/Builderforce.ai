/**
 * The city gate (the design's `buildGate`, M:2715-2726): the road in from the plaza, two posts, the yellow beam and the
 * red barrier arm. The gate faces the plaza. The arm follows the site state the shell provides round the stage
 * (`useSiteState`, the shell's `effectiveSite`): it is down while the host waits to be asked to load (idle) and while the
 * load has failed, raised otherwise (M:2520-2524, M:2844), easing between the two as the design's does.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Group } from 'three';
import type { SiteStatus } from '../../../viewSpec/agentWorldTypes';
import { useSiteState } from '../construction/constructionSite';
import { useIdleLoop } from './idleLoop';
import { Part, Repeat } from './parts';
import { LANDMARK_SITES, type Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const POSTS: Triple[] = [[-3, 2.1, 0], [3, 2.1, 0]];
/** The arm's raised angle (the design's `1.2` rad while no crew is passing). */
export const GATE_ARM_RAISED = 1.2;
/** The arm's lowered angle: across the road. */
export const GATE_ARM_DOWN = 0;
/** The site states the barrier is down in (the design's `gate: 'down' | 'closed'`). */
const GATE_DOWN: ReadonlySet<SiteStatus> = new Set<SiteStatus>(['idle', 'error', 'load-failed']);
/** The design's ease rate (per second) and the gap under which the arm is at rest. */
const ARM_RATE = 4, ARM_EPSILON = 1e-3;

/** Where the arm rests for a site state; no state (a bare stage) is an open gate. */
export function gateArmAngle(status: SiteStatus | undefined): number {
    return status && GATE_DOWN.has(status) ? GATE_ARM_DOWN : GATE_ARM_RAISED;
}

/** One frame of the arm easing toward its rest angle (the design's `+= (target − angle) · min(1, dt · 4)`). */
export function stepArm(angle: number, target: number, dt: number): number {
    const next = angle + (target - angle) * Math.min(1, dt * ARM_RATE);
    return Math.abs(target - next) < ARM_EPSILON ? target : next;
}

const [HOME_X, HOME_Z] = LANDMARK_SITES.gate.home;
/** The road runs from the plaza's centre to the gate (mockup units), and the gate turns to face along it. */
const ROAD = Math.hypot(HOME_X, HOME_Z);
const FACING = Math.atan2(HOME_X, HOME_Z);

export function CityGate({ tones: t, motion }: LandmarkProps) {
    const target = gateArmAngle(useSiteState()?.status);
    const arm = useRef<Group>(null);
    const [moving, setMoving] = useState(false);
    // A new rest angle: snap there without motion, else ease there on the stage's frames.
    useLayoutEffect(() => {
        const group = arm.current;
        if (!group) return;
        if (!motion) group.rotation.z = target;
        else setMoving(group.rotation.z !== target);
    }, [target, motion]);
    useIdleLoop(moving ? (_now, dt) => {
        const group = arm.current;
        if (!group) return;
        group.rotation.z = stepArm(group.rotation.z, target, dt);
        if (group.rotation.z === target) setMoving(false);
    } : null);
    useEffect(() => { if (!motion) setMoving(false); }, [motion]);
    return <group rotation={[0, FACING, 0]}>
        <Part shape={['box', 2, 0.05, ROAD]} color={t.road} at={[0, 0.03, -ROAD / 2]} shadow="receive" />
        <Repeat shape={['box', 0.6, 4.2, 0.6]} color={t.trim} at={POSTS} />
        <Part shape={['box', 6.8, 0.5, 0.7]} color={t.yellow} at={[0, 4.4, 0]} />
        <group ref={arm} position={[-2.6, 1.1, 0.5]} rotation={[0, 0, GATE_ARM_RAISED]}>
            <Part shape={['box', 5.2, 0.2, 0.2]} color={t.red} at={[2.6, 0, 0]} />
        </group>
    </group>;
}
