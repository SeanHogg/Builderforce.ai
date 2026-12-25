/** What the ray picks when several boxes are under the pointer: the nearest (M:4517), or a smaller one within it. */
import { describe, expect, it } from 'vitest';
import { Ray, Vector3 } from 'three';
import { hoverTargetOn } from './hoverPick';
import { target } from './targetFixture';

/** A level ray from the south, looking north (−z) at height 1. */
const north = (x = 0) => new Ray(new Vector3(x, 1, 100), new Vector3(0, 0, -1));

const kiosk = target('kiosk', { key: 'kiosk', source: 'place', min: [-3, 0, 10], max: [3, 5, 13] });
const agentAt = (key: string, z: number) => target('agent', { key, source: 'agent', min: [-1, 0, z - 1], max: [1, 3, z + 1] });

describe('hoverTargetOn', () => {
    it('regression: an agent standing behind a kiosk does not win over the kiosk under the pointer', () => {
        const behind = agentAt('behind', 0);
        expect(hoverTargetOn(north(), [behind, kiosk])?.key).toBe('kiosk');
        expect(hoverTargetOn(north(), [kiosk, behind])?.key).toBe('kiosk');
    });

    it('regression: an agent in front of a kiosk, or overlapping it, wins over it', () => {
        expect(hoverTargetOn(north(), [kiosk, agentAt('front', 20)])?.key).toBe('front');
        expect(hoverTargetOn(north(), [kiosk, agentAt('at', 10)])?.key).toBe('at');
    });

    it('regression: inside a room the nearest thing in it wins, not the room and not the smallest thing', () => {
        const room = target('door', { key: 'room', source: 'place', min: [-20, 0, -20], max: [20, 8, 40] });
        const small = target('furniture', { key: 'cup', min: [-0.5, 0, -0.5], max: [0.5, 2, 0.5] });
        expect(hoverTargetOn(north(), [small, room, agentAt('near', 20)])?.key).toBe('near');
        expect(hoverTargetOn(north(10), [small, room, agentAt('near', 20)])?.key).toBe('room');
    });
});
