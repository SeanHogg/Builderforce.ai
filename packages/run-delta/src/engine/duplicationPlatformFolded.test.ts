import type { DuplicateGroup } from '@builderforce/code/duplicates';
import { describe, expect, it } from 'vitest';
import { duplicateFindings } from '../analysis/duplicatesAnalyzer.js';
import type { DeltaFinding, DeltaRule } from '../contract.js';
import { DUPLICATE_KIND } from '../registry/analyzers.js';
import { deltaWith } from '../testing/duplicationFixtures.js';
import { duplicationCounts, duplicationSummaryLine } from './duplication.js';
import { findingsOf } from './findingLineage.js';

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

/** The duplicates rule as the engine runs it: lineage through memory's `matchLineage`, so a persisting finding keeps only the after params. */
const RULE = { id: DUPLICATE_KIND, version: 1, dimension: 'ilities.maintainability', reads: [], derive: () => ({ before: [], after: [] }) } as DeltaRule;
const NO_SCOPE = { impact: new Set<string>(), excluded: new Set<string>(), unknownBefore: new Set<string>() };
const lineageOf = (before: DuplicateGroup[], after: DuplicateGroup[]): DeltaFinding[] =>
    findingsOf(RULE, { before: duplicateFindings(before, 'before'), after: duplicateFindings(after, 'after') }, true, NO_SCOPE);
const { foldedInto: _parent, ...UNFOLDED_METHOD } = METHOD;

describe('each side of a persisting platform alternative counts by its own fold state (review regression, L-a)', () => {
    it('regression: the class pair (folded parent before) resolved after, its method pair persisting un-folded: 1 → 1', () => {
        const findings = lineageOf([CLASS, METHOD], [UNFOLDED_METHOD]);
        expect(findings.map((f) => [f.params.name, f.lineage])).toEqual(expect.arrayContaining([['FileSystem', 'resolved'], ['read', 'persisting']]));
        const c = duplicationCounts(deltaWith(findings));
        expect(c.platformAlternatives).toEqual({ before: 1, after: 1 });
        expect(c.alternatives?.map((a) => [a.name, a.foldedInto])).toEqual([['read', undefined]]);
    });

    it('regression: the class pair introduced after, its method pair persisting and folded into it only after: 1 → 1', () => {
        const c = duplicationCounts(deltaWith(lineageOf([UNFOLDED_METHOD], [CLASS, METHOD])));
        expect(c.platformAlternatives).toEqual({ before: 1, after: 1 });
    });

    it('regression: a stored finding whose evidence carries no fold state reads params.foldedInto on both sides', () => {
        const legacy = asDelta([CLASS, METHOD]).map((f) => ({ ...f, evidence: f.evidence.map(({ foldedInto: _f, ...e }) => e) }));
        expect(duplicationCounts(deltaWith(legacy)).platformAlternatives).toEqual({ before: 1, after: 1 });
    });
});
