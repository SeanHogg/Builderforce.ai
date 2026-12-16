import { describe, expect, it } from 'vitest';
import { GATE_ARM_DOWN, GATE_ARM_RAISED, gateArmAngle, stepArm } from '../world/landmarks/CityGate';
import { LANDMARK_SITES, gateAnchor, landmarkAnchors } from '../world/landmarks/landmarkSites';
import { spawnPoint } from './AgentFigures';

describe('the gate crew', () => {
    it('regression: a crew figure first stands at the city gate; a sub-agent at its parent; anyone else on its target', () => {
        const gate = { x: 4, y: 0, z: 21 };
        const walkers = new Map([['lead', { x: 1, y: 0, z: 1 }]]);
        expect(spawnPoint({ crew: true }, walkers, gate)).toEqual(gate);
        expect(spawnPoint({ parentId: 'lead', crew: true }, walkers, gate)).toEqual({ x: 1, y: 0, z: 1 });
        expect(spawnPoint({}, walkers, gate)).toBeUndefined();
        // Outside the world level there is no gate: the crew stands on its target.
        expect(spawnPoint({ crew: true }, walkers, null)).toBeUndefined();
    });

    it('regression: the gate is the gate place\'s anchor, else where the gate stands in the design', () => {
        const [x, z] = LANDMARK_SITES.gate.home;
        expect(gateAnchor([], 2).position).toEqual([x * 2, 0, z * 2]);
        const anchors = landmarkAnchors([{ id: 'site:gate', title: 'City gate', landmark: 'gate' }], 2);
        expect(gateAnchor(anchors, 2)).toBe(anchors[0]);
    });

    it('regression: the barrier arm is down while the host waits to load or the load failed, raised otherwise, and eases', () => {
        expect(gateArmAngle('idle')).toBe(GATE_ARM_DOWN);
        expect(gateArmAngle('error')).toBe(GATE_ARM_DOWN);
        expect(gateArmAngle('load-failed')).toBe(GATE_ARM_DOWN);
        expect(gateArmAngle('loading')).toBe(GATE_ARM_RAISED);
        expect(gateArmAngle('ready')).toBe(GATE_ARM_RAISED);
        expect(gateArmAngle(undefined)).toBe(GATE_ARM_RAISED);
        const half = stepArm(GATE_ARM_RAISED, GATE_ARM_DOWN, 0.1);
        expect(half).toBeLessThan(GATE_ARM_RAISED);
        expect(half).toBeGreaterThan(GATE_ARM_DOWN);
        expect(stepArm(GATE_ARM_RAISED, GATE_ARM_DOWN, 1)).toBe(GATE_ARM_DOWN);
    });
});
