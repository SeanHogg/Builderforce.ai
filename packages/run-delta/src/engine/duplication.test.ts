import { describe, expect, it } from 'vitest';
import { deltaWith, dupFinding } from '../testing/duplicationFixtures.js';
import { duplicationCounts, duplicationSummaryLine } from './duplication.js';

const A = ['src/a.ts', 10] as [string, number];
const B = ['src/b.ts', 20] as [string, number];
const C = ['lib/c.ts', 5] as [string, number];

describe('duplicationCounts', () => {
    it('counts the before side from resolved/persisting/changed and the after side from introduced/persisting/changed/present', () => {
        const c = duplicationCounts(deltaWith([
            dupFinding({ lineage: 'resolved', match: 'exact', members: [A, B] }),
            dupFinding({ lineage: 'persisting', match: 'near', name: 'f', members: [A, C] }),
            dupFinding({ lineage: 'introduced', match: 'same-name', name: 'g', members: [B, C] }),
            dupFinding({ lineage: 'present', match: 'exact', members: [A, B, C] }),
        ]));
        expect(c.before.groups).toBe(2);
        expect(c.before.byMatch).toEqual({ exact: 1, near: 1, 'same-name': 0 });
        expect(c.after.groups).toBe(3);
        expect(c.after.members).toBe(2 + 2 + 3);
        expect(c.after.byMatch).toEqual({ exact: 1, near: 1, 'same-name': 1 });
        expect(c.survivors).toHaveLength(3);
    });

    it('counts clone groups and unused code on their own fields', () => {
        const c = duplicationCounts(deltaWith([
            dupFinding({ kind: 'clone-group', lineage: 'persisting', members: [A, B] }),
            dupFinding({ kind: 'unused-export', lineage: 'resolved', members: [A] }),
            dupFinding({ kind: 'unused-export', lineage: 'introduced', members: [B] }),
            dupFinding({ kind: 'unused-file', lineage: 'persisting', members: [C] }),
        ]));
        expect([c.before.cloneGroups, c.after.cloneGroups]).toEqual([1, 1]);
        expect([c.before.unusedExports, c.after.unusedExports]).toEqual([1, 1]);
        expect([c.before.unusedFiles, c.after.unusedFiles]).toEqual([1, 1]);
        expect(c.after.groups).toBe(0);
    });

    it('filters the scope by touched paths (normalized) and keeps the whole-tree counts', () => {
        const c = duplicationCounts(deltaWith([
            dupFinding({ lineage: 'persisting', members: [A, B] }),
            dupFinding({ lineage: 'persisting', members: [C, ['lib/d.ts', 1]] }),
        ]), ['.\\src\\a.ts']);
        expect(c.after.groups).toBe(2);
        expect(c.scopeBefore.groups).toBe(1);
        expect(c.scopeAfter.groups).toBe(1);
        expect(c.survivors).toEqual([{ match: 'exact', members: ['src/a.ts:10', 'src/b.ts:20'], lineage: 'persisting' }]);
    });

    it('is not measured when the duplicates tool did not run ok', () => {
        expect(duplicationCounts(deltaWith([], false)).measured).toBe(false);
        expect(duplicationCounts(deltaWith([], true)).measured).toBe(true);
    });
});

describe('duplicationSummaryLine', () => {
    it('states before to after for every counter', () => {
        const c = duplicationCounts(deltaWith([
            dupFinding({ lineage: 'resolved', members: [A, B] }),
            dupFinding({ lineage: 'persisting', members: [B, C] }),
        ]), ['src/a.ts']);
        expect(duplicationSummaryLine(c)).toBe(
            'Duplicate implementations in measured packages: 2 → 1 (touched files 1 → 0); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.',
        );
    });

    it('says not measured when the analyzer did not run', () => {
        expect(duplicationSummaryLine(duplicationCounts(deltaWith([], false)))).toBe(
            'Duplicate implementations: not measured (duplicates analyzer did not run).',
        );
    });
});
