import { describe, expect, it } from 'vitest';
import { facts } from '../testing/fixturePorts.js';
import { blastRadius } from './blastRadius.js';

describe('regression: blast radius bands use the shared nearest-rank percentile', () => {
    const side = facts({ imports: new Map([['a', ['b']], ['c', ['b']]]) });
    /** A score of 2 × `entries` (no changed files): the entry-point term alone. */
    const bandAt = (entries: number, pastScores: readonly number[]) => blastRadius({
        changedFiles: [], entryPoints: Array.from({ length: entries }, (_, i) => `e${i}`), before: side, after: side, churn: new Map(), pastScores,
    }).band;

    it('an odd, unsorted history with a non-finite score bands at the same nearest-rank p50 / p90 as before', () => {
        // Finite history 0, 2, …, 20 (11 values): nearest-rank p50 = 10 (rank 6), p90 = 18 (rank 10).
        const past = [20, 4, Number.NaN, 0, 16, 8, 2, 18, 6, 12, 10, 14];
        expect(bandAt(4, past)).toBe('low'); // 8 < 10
        expect(bandAt(5, past)).toBe('medium'); // 10 is not below p50, and ≤ p90
        expect(bandAt(9, past)).toBe('medium'); // 18 ≤ 18
        expect(bandAt(10, past)).toBe('high'); // 20 > 18
    });
});
