import type { DuplicateGroup } from '@builderforce/code/duplicates';
import { describe, expect, it } from 'vitest';
import { duplicateFindings } from '../analysis/duplicatesAnalyzer.js';
import type { DeltaFinding } from '../contract.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { duplicationCounts, duplicationSummaryLine } from './duplication.js';

const OS = { axis: 'os', alternatives: ['linux', 'win'] };
const member = (path: string, name: string, startLine: number, endLine: number) => ({ path, name, startLine, endLine });

/** A class pair split by platform, and its nested method pair (also a platform pair) folded into it, as `findDuplicateGroups` gives them. */
const CLASS: DuplicateGroup = {
    id: 'platform-alternative:c', match: 'platform-alternative', anchor: 'c', name: 'FileSystem', lines: 50, platform: OS,
    members: [member('linux/FileSystem.cs', 'FileSystem', 1, 50), member('win/FileSystem.cs', 'FileSystem', 1, 50)],
};
const METHOD: DuplicateGroup = {
    id: 'platform-alternative:m', match: 'platform-alternative', anchor: 'm', name: 'read', lines: 11, platform: OS, foldedInto: CLASS.id,
    members: [member('linux/FileSystem.cs', 'read', 10, 20), member('win/FileSystem.cs', 'read', 10, 20)],
};

const asDelta = (groups: DuplicateGroup[]): DeltaFinding[] => duplicateFindings(groups, 'after').map((f) => ({
    identity: f.identity, dimension: 'ilities.maintainability', ruleId: f.kind, ruleVersion: 1, severity: f.severity,
    lineage: 'persisting', confidence: f.confidence, params: f.params, evidence: f.evidence,
}));

describe('a platform alternative folded into its platform-alternative parent', () => {
    it('regression: carries params.foldedInto (the parent id); the parent carries none', () => {
        const [cls, method] = duplicateFindings([CLASS, METHOD], 'after');
        expect(cls!.params.foldedInto).toBeUndefined();
        expect(method!.params.foldedInto).toBe(CLASS.id);
    });

    it('regression: is listed with the alternatives but not counted (platform count 1, both listed)', () => {
        const c = duplicationCounts(deltaWith(asDelta([CLASS, METHOD])), ['win/FileSystem.cs']);
        expect(c.platformAlternatives).toEqual({ before: 1, after: 1 });
        expect(c.alternatives?.map((a) => [a.name, a.foldedInto])).toEqual([['FileSystem', undefined], ['read', CLASS.id]]);
        expect(c.after.groups).toBe(0);
        expect(duplicationSummaryLine(c)).toContain('Platform alternatives (reported, not failing): 1 → 1.');
    });
});
