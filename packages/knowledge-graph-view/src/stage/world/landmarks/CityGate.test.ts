import { describe, expect, it } from 'vitest';
import { GATE_ARM_DOWN, GATE_ARM_RAISED, gateArmAngle, stepArm } from './CityGate';
import { LANDMARK_SITES, gateRoad, landmarkAnchors } from './landmarkSites';
import type { LandmarkProps } from './types';

describe('the city gate arm', () => {
    it('rests down while the site waits or failed, raised otherwise and on a bare stage', () => {
        expect(gateArmAngle('idle')).toBe(GATE_ARM_DOWN);
        expect(gateArmAngle('load-failed')).toBe(GATE_ARM_DOWN);
        expect(gateArmAngle('ready')).toBe(GATE_ARM_RAISED);
        expect(gateArmAngle(undefined)).toBe(GATE_ARM_RAISED);
    });

    it('eases toward its rest angle without overshooting, and snaps once within rest', () => {
        const step = stepArm(GATE_ARM_DOWN, GATE_ARM_RAISED, 0.05);
        expect(step).toBeCloseTo(GATE_ARM_RAISED * 0.2);
        expect(stepArm(GATE_ARM_DOWN, GATE_ARM_RAISED, 10)).toBe(GATE_ARM_RAISED);
        expect(stepArm(GATE_ARM_RAISED - 1e-4, GATE_ARM_RAISED, 0.001)).toBe(GATE_ARM_RAISED);
        expect(stepArm(GATE_ARM_RAISED, GATE_ARM_RAISED, 0.016)).toBe(GATE_ARM_RAISED);
    });
});

describe('the city gate road', () => {
    it('regression: the road length and facing derive from the anchor, not a fixed site', () => {
        const [anchor] = landmarkAnchors([{ id: 'canvas:gate', title: 'Gate', landmark: 'gate' }], 2);
        const [x, z] = LANDMARK_SITES.gate.home;
        // Mockup units, whatever the world unit: the builder draws in mockup units.
        expect(gateRoad(anchor!)).toEqual({ length: Math.hypot(x, z), facing: Math.atan2(x, z) });
        // A gate anchored elsewhere gets its own road.
        expect(gateRoad({ reach: 7, yaw: 1 })).toEqual({ length: 7, facing: 1 });
    });

    it('regression: only a plaza-facing anchor has a road; a builder gets the road, never the whole anchor', () => {
        const [, launch] = landmarkAnchors([
            { id: 'canvas:gate', title: 'Gate', landmark: 'gate' },
            { id: 'canvas:launch', title: 'Launch', landmark: 'launch' },
        ]);
        expect(gateRoad(launch!)).toBeUndefined();
        const props: Record<keyof LandmarkProps, true> = { tones: true, motion: true, busy: true, road: true, siteStatus: true };
        expect(Object.keys(props)).not.toContain('anchor');
    });
});
