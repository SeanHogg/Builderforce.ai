import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { LANDMARK_SITES } from '../landmarks/landmarkSites';
import { KIOSK, kioskSlots, screenKind } from './kioskLayout';

/** A row with any landmark name (the union grows as packages add kinds). */
const row = (id: string, landmark?: string): AgentWorldRow => ({ id, title: id, ...(landmark ? { landmark } : {}) }) as unknown as AgentWorldRow;

describe('the kiosk layout', () => {
    it('stands kiosks on an arc in front of the HQ, each facing it', () => {
        const [one] = kioskSlots(1);
        expect(one!.x).toBeCloseTo(0);
        expect(one!.z).toBeCloseTo(KIOSK.radius);
        expect(Math.abs(one!.yaw)).toBeCloseTo(Math.PI);
        const slots = kioskSlots(3);
        expect(slots[0]!.x).toBeLessThan(0);
        expect(slots[2]!.x).toBeGreaterThan(0);
        for (const slot of slots) expect(Math.hypot(slot.x, slot.z)).toBeCloseTo(KIOSK.radius);
        const many = kioskSlots(KIOSK.perRing + 1);
        expect(Math.hypot(many.at(-1)!.x, many.at(-1)!.z)).toBeCloseTo(KIOSK.radius + KIOSK.ringGap);
    });

    it('picks each kiosk screen from the row landmark, never the id; a door sign otherwise', () => {
        expect(screenKind(row('canvas:a', 'app'))).toBe('app');
        expect(screenKind(row('canvas:b', 'insights'))).toBe('insights');
        expect(screenKind(row('canvas:c', 'terminal'))).toBe('terminal');
        expect(screenKind(row('place:APP'))).toBe('door');
        expect(screenKind(row('place:TERMINAL'))).toBe('door');
        expect(screenKind(row('tour'))).toBe('door');
    });

    it('regression: for every kiosk count from 1 to 100, every spot is placed, clear of every landmark home and of every other kiosk', () => {
        const homes = Object.entries(LANDMARK_SITES).map(([kind, site]) => [kind, site.home] as const);
        for (let count = 1; count <= 100; count++) {
            const slots = kioskSlots(count);
            expect(slots, `${count} kiosks`).toHaveLength(count);
            slots.forEach((slot, i) => {
                const at = `kiosk ${i} at ${slot.x.toFixed(1)},${slot.z.toFixed(1)} (${count} kiosks)`;
                for (const [kind, [x, z]] of homes) {
                    expect(Math.hypot(x - slot.x, z - slot.z), `${at} off ${kind}`).toBeGreaterThanOrEqual(KIOSK.landmarkClearance);
                }
                for (const other of slots.slice(i + 1)) {
                    expect(Math.hypot(other.x - slot.x, other.z - slot.z), `${at} apart from the next kiosks`).toBeGreaterThanOrEqual(KIOSK.width);
                }
            });
        }
    });

    it('regression: an arc a landmark crosses holds its kiosks on clear spots and is deterministic; an uncrossed arc is the design\'s even spread', () => {
        // Three kiosks clear the Ops yard: the design's even arc, unchanged.
        const three = kioskSlots(3);
        expect(three.map((slot) => Math.atan2(slot.x, slot.z))).toEqual([-KIOSK.spread, 0, KIOSK.spread].map((a) => expect.closeTo(a)));
        // Four on an even arc would stand ~4.1 from the Ops yard; they stay on the first arc, clear of it, the same every time.
        const four = kioskSlots(4);
        for (const slot of four) expect(Math.hypot(slot.x, slot.z)).toBeCloseTo(KIOSK.radius);
        const [opsX, opsZ] = LANDMARK_SITES.ops.home;
        expect(Math.hypot(opsX - four[1]!.x, opsZ - four[1]!.z)).toBeGreaterThanOrEqual(KIOSK.landmarkClearance);
        expect(kioskSlots(4)).toEqual(four);
        // Facing the HQ still holds for a moved spot.
        for (const slot of kioskSlots(40)) expect(slot.yaw).toBeCloseTo(Math.atan2(-slot.x, -slot.z));
    });
});
