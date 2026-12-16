import { describe, expect, it } from 'vitest';
import { BEACON_GLOW, beaconGlow } from './WebsiteLot';
import { blinkLit } from '../kiosk/Kiosk';

describe('the decorative pulses the idle loop drives', () => {
    it('regression: the beacon pulses only while the site runs and motion is allowed; otherwise it glows steady', () => {
        expect(beaconGlow(0.25, false, false)).toBe(BEACON_GLOW);
        expect(beaconGlow(0.25, true, true)).toBe(BEACON_GLOW);
        const glows = [0, 0.2, 0.4, 0.6].map((t) => beaconGlow(t, true, false));
        expect(new Set(glows).size).toBeGreaterThan(1);
        for (const g of glows) expect(g).toBeLessThanOrEqual(BEACON_GLOW);
    });

    it('regression: the terminal cursor is lit in the first half of each half second', () => {
        expect([0, 0.25, 0.5, 0.75, 1].map(blinkLit)).toEqual([true, true, false, false, true]);
    });
});
