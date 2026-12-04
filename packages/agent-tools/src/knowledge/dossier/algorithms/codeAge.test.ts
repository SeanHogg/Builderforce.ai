import { describe, expect, it } from 'vitest';
import { HISTORY, INVOICE, NOW } from '../fixtures.test-util.js';
import { codeAge } from './codeAge.js';

describe('codeAge', () => {
    it('reads the creating commit, the last change and the stability', () => {
        const age = codeAge(HISTORY, [INVOICE], NOW);
        expect(age.introduced).toMatchObject({ at: '2026-01-10T00:00:00Z', bounded: 0 });
        expect(age.last?.name).toBe('ann');
        expect([age.recent, age.prior]).toEqual([1, 2]);
        expect(age.stability).toBe(Math.round((100 * (2 / 275)) / (2 / 275 + 1 / 90)));
    });

    it('is bounded without a creating commit, and steady with none at all', () => {
        expect(codeAge(HISTORY.slice(0, 1), [INVOICE], NOW).introduced?.bounded).toBe(1);
        expect(codeAge([], [INVOICE], NOW)).toEqual({ recent: 0, prior: 0, stability: 100 });
    });
});
