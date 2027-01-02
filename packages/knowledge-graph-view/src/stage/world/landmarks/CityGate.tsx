/**
 * The city gate (the design's `buildGate`, M:2715-2726): the road in from the plaza, two posts, the yellow beam and the
 * red barrier arm. The gate faces the plaza along its `road`'s facing, and the road runs its length back to the plaza's
 * centre (the layer computes it from the anchor, `gateRoad`). The arm follows the site state the layer passes (`siteStatus`, the shell's `effectiveSite.status`): it
 * is down while the host waits to be asked to load (idle) and while the load has failed, raised otherwise (M:2520-2524,
 * M:2844), easing between the two as the design's does.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Group } from 'three';
import type { SiteStatus } from '../../../viewSpec/agentWorldTypes';
import { useIdleLoop } from '../idleLoop';
import { MergedSolids } from '../solids/MergedSolids';
import { Part, Repeat } from './parts';
import { box, dome, each, SIDES, type LandmarkPart } from './landmarkKit';
import type { LandmarkRoad, Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** What of the gate holds still: a post on a footing at each side of the road, the beam over it, and what the arm turns on and lies on. */
export const SOLIDS: readonly LandmarkPart[] = [
    ...each(SIDES, (side) => [
        box('dark', side * 3, 0, 0, 0.9, 0.16, 0.9, { r: 0.14 }), box('!yellow', side * 3, 0.16, 0, 0.84, 0.05, 0.84, { r: 0.14 }),
        box('trim', side * 3, 0, 0, 0.6, 4.2, 0.6, { r: 0.1 }),
        ...each(SIDES, (face) => box('!yellow', side * 3, 1.1, face * 0.3, 0.08, 2.4, 0.03)),
        dome('!yellow', side * 3, 4.7, 0, 0.17),
        box('slate', side * 2.6, 0, 0.5, 0.34, 0.98, 0.34, { r: 0.08 }),
    ]),
    box('yellow', 0, 4.15, 0, 6.8, 0.5, 0.7, { r: 0.12 }), box('pale', 0, 4.65, 0, 6.7, 0.05, 0.6, { r: 0.1 }),
    box('!yellow+', 0, 4.11, 0, 5.2, 0.05, 0.3),
    ...each(SIDES, (face) => each([-2.4, -1.2, 0, 1.2, 2.4], (x) => box('dark', x, 4.26, face * 0.345, 0.5, 0.28, 0.03))),
];
/** The board across the road behind the barrier while the load has failed (the design's `closed`). */
const CLOSED: readonly LandmarkPart[] = [
    ...each(SIDES, (side) => box('trim', side, 0, -1.6, 0.1, 1.1, 0.1)),
    box('red', 0, 1.1, -1.6, 2.8, 1.2, 0.08, { r: 0.03 }), box('white', 0, 1.57, -1.6, 2.3, 0.26, 0.1),
];
const ROAD_CLOSED: ReadonlySet<SiteStatus> = new Set<SiteStatus>(['error', 'load-failed']);
/** The white bands on the arm. */
export const ARM_BANDS: readonly Triple[] = [[0.9, 0, 0], [2.1, 0, 0], [3.3, 0, 0], [4.5, 0, 0]];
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

/** No road (a gate with no plaza to face): no length, no turn. */
const NO_ROAD: LandmarkRoad = { length: 0, facing: 0 };

export function CityGate({ tones: t, motion, road: way = NO_ROAD, siteStatus }: LandmarkProps) {
    const target = gateArmAngle(siteStatus);
    const { length: road, facing } = way;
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
    return <group rotation={[0, facing, 0]}>
        <Part shape={['box', 2, 0.05, road]} color={t.road} at={[0, 0.03, -road / 2]} shadow="receive" />
        <MergedSolids name="gate" solids={SOLIDS} tones={t} shadow="both" />
        {siteStatus && ROAD_CLOSED.has(siteStatus) ? <MergedSolids name="gate-closed" solids={CLOSED} tones={t} shadow="both" /> : null}
        <group ref={arm} position={[-2.6, 1.1, 0.5]} rotation={[0, 0, GATE_ARM_RAISED]}>
            <Part shape={['box', 5.2, 0.2, 0.2]} color={t.red} at={[2.6, 0, 0]} />
            <Repeat shape={['box', 0.4, 0.21, 0.21]} color={t.white} at={ARM_BANDS} shadow="none" />
        </group>
    </group>;
}
