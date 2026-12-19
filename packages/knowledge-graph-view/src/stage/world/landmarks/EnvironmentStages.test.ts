import { describe, expect, it } from 'vitest';
import * as environments from './EnvironmentStages';
import { LIGHTS, PAD, PLATFORM_SIDE, RAILS, SERVER, SERVERS, STAGES, TOP_HEIGHT } from './EnvironmentStages';

/** The landmark envelope: a 6×6 footprint centred on the origin, at most 5 tall. */
const HALF = 3;
const MAX_HEIGHT = 5;

describe('the environment stages', () => {
    it('stays inside the 6×6×5 landmark envelope', () => {
        expect(PAD.width / 2).toBeLessThanOrEqual(HALF);
        expect(PAD.depth / 2).toBeLessThanOrEqual(HALF);
        for (const s of STAGES) {
            expect(Math.abs(s.x) + PLATFORM_SIDE / 2).toBeLessThanOrEqual(HALF);
        }
        for (const [x, y, z] of [...SERVERS, ...LIGHTS, ...RAILS.map((r) => r.at)]) {
            expect(Math.abs(x)).toBeLessThanOrEqual(HALF);
            expect(Math.abs(z)).toBeLessThanOrEqual(HALF);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(MAX_HEIGHT);
        }
        expect(TOP_HEIGHT).toBeLessThanOrEqual(MAX_HEIGHT);
    });

    it('rises from development through staging to production, left to right', () => {
        expect(STAGES.map((s) => s.name)).toEqual(['development', 'staging', 'production']);
        expect(STAGES.map((s) => s.light)).toEqual(['yellow', 'blue', 'green']);
        for (let i = 1; i < STAGES.length; i++) {
            expect(STAGES[i].height).toBeGreaterThan(STAGES[i - 1].height);
            expect(STAGES[i].x).toBeGreaterThan(STAGES[i - 1].x);
        }
    });

    it('sits each server on its platform and joins neighbouring platforms with climbing rails', () => {
        SERVERS.forEach(([, y], i) => expect(y - SERVER.height / 2).toBeCloseTo(STAGES[i].height));
        expect(RAILS).toHaveLength((STAGES.length - 1) * 2);
        for (const r of RAILS) {
            expect(r.length).toBeGreaterThan(0);
            expect(r.pitch).toBeGreaterThan(0);
        }
    });

    it('regression: the component is a function export named EnvironmentStages', () => {
        expect(typeof environments.EnvironmentStages).toBe('function');
        expect(environments.EnvironmentStages.name).toBe('EnvironmentStages');
    });
});
