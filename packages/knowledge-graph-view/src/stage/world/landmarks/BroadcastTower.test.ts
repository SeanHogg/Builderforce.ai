import { describe, expect, it } from 'vitest';
import { BUBBLES, BroadcastTower, SIGNAL, TOWER, signalRing } from './BroadcastTower';

/** The landmark's envelope: a 6 × 6 footprint centred on the origin, 5 high, ground at y = 0. */
const HALF = 3;
const HEIGHT = 5;
const TIMES = Array.from({ length: 400 }, (_, k) => k * 0.05);

describe('the broadcast tower signal rings', () => {
    it('rest at their rest heights and size at t = 0', () => {
        SIGNAL.restY.forEach((y, i) => expect(signalRing(0, i)).toEqual({ y, scale: 1 }));
    });

    it('never sink below rest, rise past their lift or swell past their size', () => {
        for (const now of TIMES) {
            SIGNAL.restY.forEach((rest, i) => {
                const { y, scale } = signalRing(now, i);
                expect(y).toBeGreaterThanOrEqual(rest - 1e-9);
                expect(y).toBeLessThanOrEqual(rest + SIGNAL.rise + 1e-9);
                expect(scale).toBeGreaterThanOrEqual(1 - 1e-9);
                expect(scale).toBeLessThanOrEqual(1 + SIGNAL.swell + 1e-9);
            });
        }
    });

    it('stay inside the envelope at their highest and widest', () => {
        for (const now of TIMES) {
            SIGNAL.restY.forEach((_, i) => {
                const { y, scale } = signalRing(now, i);
                expect(y + SIGNAL.tube).toBeLessThanOrEqual(HEIGHT);
                expect(SIGNAL.radius * scale + SIGNAL.tube).toBeLessThanOrEqual(HALF);
            });
        }
    });
});

describe('the broadcast tower layout', () => {
    it('keeps the mast and beacon inside the envelope', () => {
        expect(TOWER.beaconY + TOWER.beaconRadius).toBeLessThanOrEqual(HEIGHT);
        expect(TOWER.legTop).toBeLessThan(TOWER.beaconY);
        expect(TOWER.legRadius).toBeLessThan(HALF);
    });

    it('keeps every speech bubble and its tail inside the envelope', () => {
        for (const [x, y, z] of BUBBLES.at) {
            expect(Math.abs(x) + BUBBLES.radius).toBeLessThanOrEqual(HALF);
            expect(Math.abs(z) + BUBBLES.radius).toBeLessThanOrEqual(HALF);
            expect(y + BUBBLES.radius).toBeLessThanOrEqual(HEIGHT);
            expect(y - BUBBLES.radius - BUBBLES.tail).toBeGreaterThanOrEqual(0);
        }
    });

    it('regression: the Social accounts landmark is a function component exported as BroadcastTower', () => {
        expect(typeof BroadcastTower).toBe('function');
        expect(BroadcastTower.name).toBe('BroadcastTower');
    });
});
