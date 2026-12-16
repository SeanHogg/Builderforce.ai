/**
 * The city gate (the design's `buildGate`, M:2715-2726): the road in from the plaza, two posts, the yellow beam and the
 * red barrier arm. The gate faces the plaza; the arm rests raised (the design's open gate) until a review state drives it.
 */

import { Part, Repeat } from './parts';
import { LANDMARK_SITES, type Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

const POSTS: Triple[] = [[-3, 2.1, 0], [3, 2.1, 0]];
/** The arm's raised angle (the design's `1.2` rad while no crew is passing). */
export const GATE_ARM_RAISED = 1.2;

const [HOME_X, HOME_Z] = LANDMARK_SITES.gate.home;
/** The road runs from the plaza's centre to the gate (mockup units), and the gate turns to face along it. */
const ROAD = Math.hypot(HOME_X, HOME_Z);
const FACING = Math.atan2(HOME_X, HOME_Z);

export function CityGate({ tones: t }: LandmarkProps) {
    return <group rotation={[0, FACING, 0]}>
        <Part shape={['box', 2, 0.05, ROAD]} color={t.road} at={[0, 0.03, -ROAD / 2]} shadow="receive" />
        <Repeat shape={['box', 0.6, 4.2, 0.6]} color={t.trim} at={POSTS} />
        <Part shape={['box', 6.8, 0.5, 0.7]} color={t.yellow} at={[0, 4.4, 0]} />
        <group position={[-2.6, 1.1, 0.5]} rotation={[0, 0, GATE_ARM_RAISED]}>
            <Part shape={['box', 5.2, 0.2, 0.2]} color={t.red} at={[2.6, 0, 0]} />
        </group>
    </group>;
}
