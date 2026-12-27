import { describe, expect, it } from 'vitest';
import type { DuplicationCounts, DuplicationSide } from '@builderforce/agent-tools/run-delta';
import { duplicationText } from './duplicationText';

const labels = {
    duplication: 'Duplicate implementations {before} → {after} (touched scope {scopeBefore} → {scopeAfter}) · unused exports {unusedBefore} → {unusedAfter}',
    duplicationNotMeasured: 'Duplicates not measured',
    duplicationPartlyMeasured: 'partly measured in touched scope: {paths}',
};
const side = (groups: number, unusedExports = 0): DuplicationSide => ({
    groups, members: 0, byMatch: { exact: 0, near: 0, 'same-name': 0 }, cloneGroups: 0, unusedExports, unusedFiles: 0,
});
const counts = (over: Partial<DuplicationCounts> = {}): DuplicationCounts => ({
    measured: true, before: side(3, 5), after: side(2, 4), scopeBefore: side(1), scopeAfter: side(0), survivors: [], ...over,
}) as DuplicationCounts;
const plain = (n: number): string => String(n);

describe('duplicationText', () => {
    it('is no line for a summary stored before the measurement existed', () => {
        expect(duplicationText(labels, undefined, plain)).toBeUndefined();
    });

    it('says not measured when the duplicates analyzer did not run', () => {
        expect(duplicationText(labels, counts({ measured: false }), plain)).toBe('Duplicates not measured');
    });

    it('fills the before / after, touched-scope and unused-export counts', () => {
        expect(duplicationText(labels, counts(), plain)).toBe('Duplicate implementations 3 → 2 (touched scope 1 → 0) · unused exports 5 → 4');
    });

    it('formats every number through the host formatter', () => {
        const grouped = (n: number): string => `#${n}`;
        expect(duplicationText(labels, counts(), grouped)).toBe('Duplicate implementations #3 → #2 (touched scope #1 → #0) · unused exports #5 → #4');
    });

    it('regression: a measured run with zero everywhere is a line of zeros, not "not measured"', () => {
        const zero = counts({ before: side(0), after: side(0), scopeBefore: side(0), scopeAfter: side(0) });
        expect(duplicationText(labels, zero, plain)).toBe('Duplicate implementations 0 → 0 (touched scope 0 → 0) · unused exports 0 → 0');
    });
});
