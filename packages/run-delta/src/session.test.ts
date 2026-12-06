import { describe, expect, it } from 'vitest';
import type { DeltaFinding, DimensionResult, Lineage, RunDelta } from './contract.js';
import { SESSION_FINDINGS_LIMIT, sessionReport } from './session.js';

function finding(ruleId: string, lineage: Lineage, path: string, extra: Partial<DeltaFinding> = {}): DeltaFinding {
    const anchor = `${ruleId}@1:file:${path}#k`;
    return {
        identity: { id: `${anchor}|${path}`, anchor, anchorKind: 'file', members: [path] },
        dimension: 'quality', ruleId, ruleVersion: 1, severity: 'error', lineage, confidence: 'measured', params: { k: 1 },
        evidence: [{ side: 'after', path, line: 7, snippet: 'x()' }],
        ...extra,
    };
}

function dimension(findings: DeltaFinding[], measuredBy: DimensionResult['measuredBy'] = []): DimensionResult {
    return { id: 'quality', verdict: 'worse', reasons: [], findings, metrics: [], measuredBy };
}

function deltaOf(findings: DeltaFinding[], extra: Partial<RunDelta> = {}, measuredBy: DimensionResult['measuredBy'] = []): RunDelta {
    return {
        version: 1, runId: 'session:abc:1',
        before: { manifestGeneration: 'g1', merkleRoot: 'm1' }, after: { manifestGeneration: 'g2', merkleRoot: 'm2' },
        impact: { changedFiles: ['src/a.ts', 'src/b.ts'], renamed: [], dependents: [], entryPoints: [] },
        excluded: [], dimensions: [dimension(findings, measuredBy)], headline: 'worse',
        summary: { verdict: 'worse', clauses: [], unchanged: [], notMeasured: [] },
        blastRadius: { score: 0, band: 'low', formula: 'v1', reasons: [] }, blocking: [], digest: 'd'.repeat(64),
        ...extra,
    };
}

describe('sessionReport', () => {
    it('keeps only fresh findings and counts every lineage', () => {
        const report = sessionReport(deltaOf([
            finding('a', 'introduced', 'src/a.ts'), finding('b', 'changed', 'src/a.ts'), finding('c', 'resolved', 'src/a.ts'),
            finding('d', 'persisting', 'src/a.ts'), finding('e', 'present', 'src/a.ts'),
            finding('w', 'introduced', 'src/a.ts', { waiver: { by: 'u', reason: 'r', at: 't' } }),
        ]));
        expect(report.findings.map((f) => f.ruleId).sort()).toEqual(['a', 'b']);
        expect(report.counts).toEqual({ introduced: 2, changed: 1, resolved: 1, persisting: 1 });
        expect(report.findings[0]).toMatchObject({ files: ['src/a.ts'], line: 7, snippet: 'x()', confidence: 'measured' });
    });

    it('filters by paths and reports only the session files that were measured', () => {
        const report = sessionReport(
            deltaOf([finding('a', 'introduced', 'src/a.ts'), finding('b', 'introduced', 'src/b.ts')]),
            { paths: ['.\\src\\b.ts', 'src/zzz.ts'], baseCommit: 'abc123' },
        );
        expect(report.findings.map((f) => f.ruleId)).toEqual(['b']);
        expect(report.changedFiles).toEqual(['src/b.ts']);
        expect(report.baseCommit).toBe('abc123');
    });

    it('matches a finding by its identity members (src: node refs) too', () => {
        const f = finding('g', 'introduced', 'src/other.ts', { evidence: [] });
        f.identity = { ...f.identity, members: ['src/a.ts#sym'] };
        expect(sessionReport(deltaOf([f]), { paths: ['src/a.ts'] }).findings.map((x) => x.files)).toEqual([['src/a.ts']]);
    });

    it('orders blocking first, then severity error > warn > info, then path', () => {
        const report = sessionReport(deltaOf([
            finding('i', 'introduced', 'src/a.ts', { severity: 'info' }),
            finding('w', 'introduced', 'src/a.ts', { severity: 'warn' }),
            finding('e2', 'introduced', 'src/b.ts'),
            finding('e1', 'introduced', 'src/a.ts'),
            finding('blk', 'introduced', 'src/z.ts'),
        ], { blocking: ['blk', 'analyzer-pending:knip'] }));
        expect(report.findings.map((f) => f.ruleId)).toEqual(['blk', 'e1', 'e2', 'w', 'i']);
        expect(report.findings[0]!.blocking).toBe(true);
        expect(report.blocking).toEqual(['blk']);
    });

    it('caps at the limit and flags truncation', () => {
        const many = Array.from({ length: SESSION_FINDINGS_LIMIT + 5 }, (_, n) => finding(`r${n}`, 'introduced', 'src/a.ts'));
        const report = sessionReport(deltaOf(many));
        expect(report.findings).toHaveLength(SESSION_FINDINGS_LIMIT);
        expect(report.truncated).toBe(true);
        const small = sessionReport(deltaOf(many), { limit: 100 });
        expect(small.findings).toHaveLength(SESSION_FINDINGS_LIMIT + 5);
        expect(small.truncated).toBe(false);
    });

    it('lists each tool once with its worst status', () => {
        const report = sessionReport(deltaOf([], {}, [
            { tool: 'knip', version: '1', status: 'ok' }, { tool: 'knip', version: '1', status: 'failed', reason: 'boom' },
            { tool: 'jscpd', version: '1', status: 'pending' },
        ]));
        expect(report.analyzers).toEqual([{ tool: 'jscpd', status: 'pending' }, { tool: 'knip', status: 'failed', reason: 'boom' }]);
    });

    it('regression: an autonomous-mode delta (what a session delta is computed as) marks its blocking rule blocking', () => {
        const report = sessionReport(deltaOf(
            [finding('cycle-introduced', 'introduced', 'src/a.ts'), finding('other', 'introduced', 'src/a.ts')],
            { blocking: ['cycle-introduced', 'analyzer-pending:knip', 'not-comparable:knip'] },
        ));
        expect(report.findings.find((f) => f.ruleId === 'cycle-introduced')!.blocking).toBe(true);
        expect(report.findings.find((f) => f.ruleId === 'other')!.blocking).toBe(false);
        expect(report.findings[0]!.ruleId).toBe('cycle-introduced');
        expect(report.blocking).toEqual(['cycle-introduced', 'not-comparable:knip']);
    });

    it('regression: only an error-severity fresh finding is what makes its rule block (as blockingCodes derives it)', () => {
        const report = sessionReport(deltaOf(
            [finding('r', 'introduced', 'src/a.ts', { severity: 'warn' }), finding('r', 'introduced', 'src/b.ts'), finding('r', 'persisting', 'src/c.ts')],
            { blocking: ['r'] },
        ));
        expect(report.findings.map((f) => [f.files[0], f.blocking])).toEqual([['src/b.ts', true], ['src/a.ts', false]]);
    });

    it('regression: counts only the findings touching the session paths', () => {
        const report = sessionReport(deltaOf([
            finding('a', 'persisting', 'src/a.ts'), finding('b', 'persisting', 'src/b.ts'),
            finding('c', 'introduced', 'src/b.ts'), finding('d', 'resolved', 'src/b.ts'),
        ]), { paths: ['src/a.ts'] });
        expect(report.counts).toEqual({ introduced: 0, changed: 0, resolved: 0, persisting: 1 });
    });

    it('names the repository root its paths are relative to', () => {
        expect(sessionReport(deltaOf([]), { repoRoot: '/work/repo' }).repoRoot).toBe('/work/repo');
        expect(sessionReport(deltaOf([])).repoRoot).toBeUndefined();
    });

    it('a delta with no blocking codes marks nothing blocking', () => {
        const report = sessionReport(deltaOf([finding('a', 'introduced', 'src/a.ts')]));
        expect(report.findings[0]!.blocking).toBe(false);
        expect(report.blocking).toEqual([]);
    });
});
