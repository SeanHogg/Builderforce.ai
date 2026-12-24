import { describe, expect, it } from 'vitest';
import { deltaWith, dupFinding } from '../testing/duplicationFixtures.js';
import { duplicationCounts, failingSurvivors, type DuplicationCounts } from './duplication.js';

const NEON = ['crates/bfi-core/src/simd/neon/q8.rs', 59] as [string, number];
const X86 = ['crates/bfi-core/src/simd/x86/q8.rs', 66] as [string, number];

/** An introduced same-name group of `codes_tile`, one per architecture, as the detector labels it. */
const platformPair = () => {
    const f = dupFinding({ lineage: 'introduced', match: 'same-name', name: 'codes_tile', members: [NEON, X86] });
    return { ...f, severity: 'info' as const, params: { ...f.params, match: 'platform-alternative', platform: 'arch:arm,x86' } };
};

describe('the gate and platform alternatives (review regression)', () => {
    it('regression: an introduced neon/x86 platform-alternative pair never fails the gate, consolidation or not', () => {
        const c = duplicationCounts(deltaWith([platformPair()]), [NEON[0]]);
        expect(failingSurvivors(c, false)).toEqual([]);
        expect(failingSurvivors(c, true)).toEqual([]);
        expect([c.scopeAfter.groups, c.survivors.length]).toEqual([0, 0]);
        expect(c.alternatives?.map((s) => s.name)).toEqual(['codes_tile']);
    });

    it('regression: an EXACT cross-platform copy still fails the gate', () => {
        const c = duplicationCounts(deltaWith([dupFinding({ lineage: 'introduced', match: 'exact', name: 'codes_tile', members: [NEON, X86] })]), [NEON[0]]);
        expect(failingSurvivors(c, false).map((s) => s.match)).toEqual(['exact']);
    });

    it('regression: a platform-alternative survivor in counts built elsewhere is still never failing', () => {
        const counts = {
            measured: true, survivors: [{ match: 'platform-alternative', name: 'codes_tile', members: [], lineage: 'introduced' }],
        } as unknown as DuplicationCounts;
        expect(failingSurvivors(counts, false)).toEqual([]);
    });
});
