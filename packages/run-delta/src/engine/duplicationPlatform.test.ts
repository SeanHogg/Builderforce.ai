import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../contract.js';
import { deltaWith, dupFinding } from '../testing/duplicationFixtures.js';
import { analyzerTier } from './analyzers.js';
import { duplicationCounts, duplicationSummaryLine, failingSurvivors } from './duplication.js';

const A = ['src/arch/arm.rs', 1] as [string, number];
const B = ['src/arch/x86.rs', 1] as [string, number];
const C = ['lib/c.rs', 5] as [string, number];

const BASE = 'Duplicate implementations in measured packages: 1 → 1 (touched files 1 → 1); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.';

/** A `platform-alternative` group (the shared fixture spells only the three failing matches). */
const platformFinding = (lineage: 'introduced' | 'persisting' | 'resolved') => {
    const f = dupFinding({ lineage, name: 'dot', members: [A, B] });
    return { ...f, severity: 'info' as const, params: { ...f.params, match: 'platform-alternative', platform: 'arch:arm,x86' } };
};

describe('platform alternatives in the duplication counts (review regression)', () => {
    it('regression: are counted on their own, never as groups, members, byMatch keys or survivors', () => {
        const c = duplicationCounts(deltaWith([
            platformFinding('persisting'), platformFinding('introduced'),
            dupFinding({ lineage: 'persisting', match: 'exact', members: [A, C] }),
        ]), ['src/arch/arm.rs']);
        expect([c.before.groups, c.after.groups, c.after.members]).toEqual([1, 1, 2]);
        expect(c.after.byMatch).toEqual({ exact: 1, near: 0, 'same-name': 0 });
        expect(c.survivors.map((s) => s.match)).toEqual(['exact']);
        expect(failingSurvivors(c, true).map((s) => s.match)).toEqual(['exact']);
        expect(c.platformAlternatives).toEqual({ before: 1, after: 2 });
        expect(c.alternatives?.map((s) => [s.match, s.lineage])).toEqual([['platform-alternative', 'persisting'], ['platform-alternative', 'introduced']]);
        expect(duplicationSummaryLine(c)).toBe(`${BASE} Platform alternatives (reported, not failing): 1 → 2.`);
    });

    it('regression: only in-scope after-side alternatives are listed; a resolved one is counted before only', () => {
        const c = duplicationCounts(deltaWith([platformFinding('resolved'), platformFinding('persisting')]), ['lib/other.rs']);
        expect(c.platformAlternatives).toEqual({ before: 2, after: 1 });
        expect(c.alternatives).toEqual([]);
    });

    it('regression: absent, and the summary line unchanged, when there are none', () => {
        const c = duplicationCounts(deltaWith([dupFinding({ lineage: 'persisting', match: 'exact', members: [A, C] })]));
        expect(c.platformAlternatives).toBeUndefined();
        expect(c.alternatives).toBeUndefined();
        expect(duplicationSummaryLine(c)).toBe(BASE);
    });
});

/** A measured delta whose duplicates row names what it could not measure. */
function measuredWith(languages: string[], unmeasured?: string[]): RunDelta {
    const delta = deltaWith([]);
    delta.dimensions[0]!.measuredBy = [{ tool: 'duplicates', version: 'duplicates@13', status: 'ok', languages, ...(unmeasured ? { unmeasuredLanguages: unmeasured } : {}) }];
    return delta;
}

const EMPTY = 'Duplicate implementations in measured packages: 0 → 0 (touched files 0 → 0); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.';

describe('unmeasured languages (review regression, MED 6)', () => {
    it('regression: are read from the duplicates row and named, by label, in the summary line', () => {
        const c = duplicationCounts(measuredWith(['js', 'python'], ['rust', 'c_sharp', 'cpp']));
        expect(c.unmeasuredLanguages).toEqual(['rust', 'c_sharp', 'cpp']);
        expect(duplicationSummaryLine(c)).toBe(
            `${EMPTY} Languages measured: JS/TS, python. Not measured: rust, C#, C++ (parse failed or grammar did not load).`,
        );
    });

    it('regression: leave the line unchanged when every language was measured', () => {
        const c = duplicationCounts(measuredWith(['js', 'rust'], []));
        expect(c.unmeasuredLanguages).toBeUndefined();
        expect(duplicationSummaryLine(c)).toBe(`${EMPTY} Languages measured: JS/TS, rust.`);
    });

    it('regression: travel from the analyzer result onto its measuredBy row', async () => {
        const row = {
            tool: 'duplicates', sides: 'both' as const,
            kinds: { 'duplicate-implementation': { dimension: 'ilities.maintainability' as const, version: 1 } },
        };
        const analyze = async (_side: 'before' | 'after', tool: string) =>
            ({ tool, version: 'duplicates@13', status: 'ok' as const, languages: ['js'], unmeasuredLanguages: ['rust'], findings: [] });
        const tier = await analyzerTier([row as never], { analyze } as never, {} as never, { staticIds: new Set(), blocking: new Set() } as never);
        const measuredBy = tier.contributions.flatMap((c) => c.measuredBy);
        expect(measuredBy.find((m) => m.tool === 'duplicates' && m.status === 'ok')?.unmeasuredLanguages).toEqual(['rust']);
    });
});
