import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../contract.js';
import { normalizeRunDelta } from './normalizeRunDelta.js';

const asDelta = (raw: unknown): RunDelta => raw as RunDelta;

describe('normalizeRunDelta', () => {
    it('returns a complete delta as the same object', () => {
        const complete = asDelta({ dimensions: [{ id: 'a', measuredBy: [], reasons: [], findings: [] }], blocking: [], digest: 'x' });
        expect(normalizeRunDelta(complete)).toBe(complete);
    });

    it('regression: fills missing or null `dimensions`, `measuredBy`, `reasons`, `findings` and `blocking` with []', () => {
        const old = normalizeRunDelta(asDelta({ dimensions: [{ id: 'a' }, null], digest: 'x' }));
        expect(old.dimensions).toEqual([{ id: 'a', measuredBy: [], reasons: [], findings: [] }]);
        expect(old.blocking).toEqual([]);
        expect(old.digest).toBe('x');
        expect(normalizeRunDelta(asDelta({ digest: 'x' })).dimensions).toEqual([]);
        expect(normalizeRunDelta(asDelta({ dimensions: null, blocking: null })).blocking).toEqual([]);
    });

    it('keeps the arrays a partial row does have', () => {
        const out = normalizeRunDelta(asDelta({ dimensions: [{ id: 'a', reasons: ['r'] }], blocking: ['b'] }));
        expect(out.dimensions[0]).toMatchObject({ reasons: ['r'], measuredBy: [], findings: [] });
        expect(out.blocking).toEqual(['b']);
    });
});
