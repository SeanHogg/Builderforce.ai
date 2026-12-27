import { describe, expect, it } from 'vitest';
import type { DeltaFinding, RunDelta } from './contract.js';
import type { LedgerStandard } from './standardsLedger.js';
import { summarizeRunDelta } from './summary.js';

const finding = (ruleId: string, line: number): DeltaFinding => {
    const anchor = `${ruleId}@1:file:src/a.ts#k`;
    return {
        identity: { id: `${anchor}|src/a.ts`, anchor, anchorKind: 'file', members: ['src/a.ts'] },
        dimension: 'security', ruleId, ruleVersion: 1, severity: 'error', lineage: 'introduced', confidence: 'heuristic',
        params: {}, evidence: [{ side: 'after', path: 'src/a.ts', line, snippet: 'x()' }],
    };
};

const delta: RunDelta = {
    version: 1,
    runId: 'run-1',
    before: { manifestGeneration: 'g1', merkleRoot: 'm1' },
    after: { manifestGeneration: 'g2', merkleRoot: 'm2' },
    impact: { changedFiles: ['src/a.ts'], renamed: [], dependents: [], entryPoints: [] },
    excluded: [],
    dimensions: [{
        id: 'security', verdict: 'worse', reasons: [], findings: [finding('weak-crypto', 7)], metrics: [],
        measuredBy: [{ tool: 'run-delta', version: '1', status: 'ok' }],
    }],
    headline: 'worse',
    summary: { verdict: 'worse', clauses: [{ dimension: 'security', verdict: 'worse', code: 'weak-crypto', count: 1 }], unchanged: [], notMeasured: [] },
    blastRadius: { score: 0.1, band: 'low', formula: 'v1', reasons: [] },
    blocking: [],
    digest: 'd'.repeat(64),
} as RunDelta;

const meta = { repoKey: 'repo', surface: 'vscode', mode: 'interactive', computedAt: '2026-12-18T00:00:00.000Z' } as const;
const standards: readonly LedgerStandard[] = [
    { id: 'security', decidedBy: { kind: 'rules', ruleIds: ['weak-crypto'] } },
    { id: 'layers', decidedBy: { kind: 'rules', ruleIds: ['layer-boundary'] } },
    { id: 'one-system', decidedBy: { kind: 'review' } },
];

describe('summarizeRunDelta standards ledger', () => {
    it('regression: with the standards handed in, the summary carries the PASS/FAIL ledger of the run', () => {
        const summary = summarizeRunDelta(delta, { ...meta, standards, review: [{ id: 'one-system', verdict: 'pass' }] });
        expect(summary.standards).toEqual([
            { id: 'security', verdict: 'fail', at: ['src/a.ts:7'], atTotal: 1 },
            { id: 'layers', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['layer-boundary'] },
            { id: 'one-system', verdict: 'pass', at: [] },
        ]);
    });

    it('regression: a rules standard passes only when the delta measured its rule (layer-boundary ran ok)', () => {
        const measured = {
            ...delta,
            dimensions: [...delta.dimensions, {
                id: 'ilities.flexibility', verdict: 'same', reasons: [], findings: [], metrics: [],
                measuredBy: [{ tool: 'layer-boundary', version: '1', status: 'ok' }],
            }],
        } as RunDelta;
        expect(summarizeRunDelta(measured, { ...meta, standards }).standards?.[1]).toEqual({ id: 'layers', verdict: 'pass', at: [] });
    });

    it('regression: a skipped rule (layer-boundary with no layers declared) is not measured, never a pass', () => {
        const skipped = {
            ...delta,
            dimensions: [...delta.dimensions, {
                id: 'ilities.flexibility', verdict: 'same', reasons: [], findings: [], metrics: [],
                measuredBy: [{ tool: 'layer-boundary', version: '1', status: 'skipped', reason: 'no-layers' }],
            }],
        } as RunDelta;
        expect(summarizeRunDelta(skipped, { ...meta, standards }).standards?.[1])
            .toEqual({ id: 'layers', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['layer-boundary'] });
    });

    it('regression: without the standards the summary has no standards key', () => {
        expect('standards' in summarizeRunDelta(delta, meta)).toBe(false);
    });
});
