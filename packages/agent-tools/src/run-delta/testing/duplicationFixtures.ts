/**
 * testing/duplicationFixtures.ts — RunDelta and SessionDeltaReport builders for the duplicate-implementation gate's tests.
 * Not exported from the package.
 */

import type { DeltaFinding, Lineage, RunDelta } from '../contract.js';
import type { SessionDeltaReport } from '../session.js';
import { sessionReport } from '../session.js';

export interface DupSpec {
    kind?: string;
    lineage: Lineage;
    match?: 'exact' | 'near' | 'same-name';
    name?: string;
    /** [path, line] per member. */
    members: Array<[string, number]>;
}

export function dupFinding(spec: DupSpec): DeltaFinding {
    const kind = spec.kind ?? 'duplicate-implementation';
    const paths = spec.members.map(([p]) => p).sort();
    const anchor = `${kind}@1:group:${spec.name ?? paths.join('|')}`;
    return {
        identity: { id: `${anchor}|${paths.join('|')}`, anchor, anchorKind: 'group', members: paths },
        dimension: 'ilities.maintainability', ruleId: kind, ruleVersion: 1, severity: 'error', lineage: spec.lineage, confidence: 'measured',
        params: { match: spec.match ?? 'exact', members: spec.members.length, lines: 10, ...(spec.name ? { name: spec.name } : {}) },
        evidence: spec.members.map(([path, line]) => ({ side: 'after' as const, path, line })),
    };
}

export function deltaWith(findings: DeltaFinding[], measured = true): RunDelta {
    return {
        version: 1, runId: 'dup-run',
        before: { manifestGeneration: 'g1', merkleRoot: 'm1' }, after: { manifestGeneration: 'g2', merkleRoot: 'm2' },
        impact: { changedFiles: [], renamed: [], dependents: [], entryPoints: [] },
        excluded: [],
        dimensions: [{
            id: 'ilities.maintainability', verdict: 'same', reasons: [], findings, metrics: [],
            measuredBy: measured ? [{ tool: 'duplicates', version: 'duplicates@1', status: 'ok' }] : [{ tool: 'duplicates', version: '', status: 'skipped', reason: 'not-bound' }],
        }],
        headline: 'same',
        summary: { verdict: 'same', clauses: [], unchanged: [], notMeasured: [] },
        blastRadius: { score: 0, band: 'low', formula: 'v1', reasons: [] }, blocking: [], digest: 'd'.repeat(64),
    } as RunDelta;
}

/** A session report over a delta, scoped to `paths` (as the host would). */
export const reportWith = (findings: DeltaFinding[], paths?: string[], measured = true): SessionDeltaReport =>
    sessionReport(deltaWith(findings, measured), paths ? { paths } : {});
