import { describe, expect, it } from 'vitest';
import type { DuplicationCounts, DuplicationSide } from '@builderforce/agent-tools/run-delta';
import { duplicationText } from './duplicationText';

const labels = {
    duplication: 'Duplicate implementations {before} → {after} (touched scope {scopeBefore} → {scopeAfter}) · unused exports {unusedBefore} → {unusedAfter}',
    duplicationNotMeasured: 'Duplicates not measured',
    duplicationPartlyMeasured: 'partly measured in touched scope: {paths}',
};
const side = (groups: number): DuplicationSide => ({
    groups, members: 0, byMatch: { exact: 0, near: 0, 'same-name': 0 }, cloneGroups: 0, unusedExports: 0, unusedFiles: 0,
});
const counts = (over: Partial<DuplicationCounts> = {}): DuplicationCounts => ({
    measured: true, before: side(1), after: side(1), scopeBefore: side(0), scopeAfter: side(0), survivors: [], ...over,
}) as DuplicationCounts;
const plain = (n: number): string => String(n);
const BASE = 'Duplicate implementations 1 → 1 (touched scope 0 → 0) · unused exports 0 → 0';

describe('duplicationText: touched files measured only in part (review regression, MED 2)', () => {
    it('regression: names them, never a silent clean scope', () => {
        expect(duplicationText(labels, counts({ partialInScope: ['src/lib.rs', 'src/b.rs'] }), plain))
            .toBe(`${BASE} · partly measured in touched scope: src/lib.rs, src/b.rs`);
    });

    it('regression: uses the host label when the catalog carries one', () => {
        const withLabel = { ...labels, duplicationPartlyMeasured: 'teilweise gemessen: {paths}' };
        expect(duplicationText(withLabel, counts({ partialInScope: ['src/lib.rs'] }), plain)).toBe(`${BASE} · teilweise gemessen: src/lib.rs`);
    });

    it('regression: leaves the line unchanged when none is in scope', () => {
        expect(duplicationText(labels, counts({ partialInScope: [] }), plain)).toBe(BASE);
        expect(duplicationText(labels, counts(), plain)).toBe(BASE);
    });
});
