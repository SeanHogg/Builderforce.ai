import { describe, expect, it } from 'vitest';
import type { SessionDeltaReport, SessionFinding } from './session.js';
import { ALL_SESSION_FINDINGS, SESSION_FINDINGS_LIMIT } from './session.js';
import { buildStandardsLedger, type LedgerFinding, type LedgerStandard } from './standardsLedger.js';
import { staticSessionDelta } from './staticSession.js';
import { sessionStandardsLedger } from './summary.js';
import { MAX_SUMMARY_SURVIVORS } from './summaryCaps.js';

const STANDARDS: LedgerStandard[] = [
    { id: 'catch-reports', decidedBy: { kind: 'rules', ruleIds: ['catch-swallowed'] } },
    { id: 'registry-as-data', decidedBy: { kind: 'rules+review', ruleIds: ['kind-switch'] } },
    { id: 'one-system', decidedBy: { kind: 'review' } },
];

const sessionFinding = (ruleId: string, line: number): SessionFinding => ({
    ruleId, dimension: 'quality', severity: 'warn', lineage: 'introduced', files: ['src/a.ts'], line,
    params: {}, blocking: false, confidence: 'measured',
});
const report = (findings: SessionFinding[], truncated: boolean): SessionDeltaReport => ({
    runId: 'r', headline: 'worse', blocking: [], changedFiles: ['src/a.ts'], findings, truncated,
    counts: { introduced: findings.length, changed: 0, resolved: 0, persisting: 0 }, analyzers: [], unmeasured: [],
});

describe('buildStandardsLedger location cap', () => {
    const many = (n: number): LedgerFinding[] => Array.from({ length: n }, (_, i) => ({ ruleId: 'catch-swallowed', files: ['src/a.ts'], line: i + 1 }));

    it('regression: a failing row lists at most MAX_SUMMARY_SURVIVORS (20) locations and atTotal counts every unique one', () => {
        expect(MAX_SUMMARY_SURVIVORS).toBe(20);
        const [row] = buildStandardsLedger({ standards: STANDARDS.slice(0, 1), findings: many(MAX_SUMMARY_SURVIVORS + 7), changedFiles: ['src/a.ts'] });
        expect(row!.verdict).toBe('fail');
        expect(row!.at).toHaveLength(MAX_SUMMARY_SURVIVORS);
        expect(row!.at[0]).toBe('src/a.ts:1');
        expect(row!.atTotal).toBe(MAX_SUMMARY_SURVIVORS + 7);
    });

    it('atTotal equals the listed count when every location fits', () => {
        const [row] = buildStandardsLedger({ standards: STANDARDS.slice(0, 1), findings: many(MAX_SUMMARY_SURVIVORS), changedFiles: ['src/a.ts'] });
        expect(row!.at).toHaveLength(MAX_SUMMARY_SURVIVORS);
        expect(row!.atTotal).toBe(MAX_SUMMARY_SURVIVORS);
    });

    it('regression: atTotal counts unique locations — repeated findings, and a reviewer location a rule already named, count once', () => {
        const repeated = [...many(3), ...many(3)];
        const [, row] = buildStandardsLedger({
            standards: STANDARDS, changedFiles: ['src/a.ts'],
            findings: repeated.map((f) => ({ ...f, ruleId: 'kind-switch' })),
            review: [{ id: 'registry-as-data', verdict: 'fail', at: 'src/a.ts:2' }],
        });
        expect(row!.at).toEqual(['src/a.ts:1', 'src/a.ts:2', 'src/a.ts:3']);
        expect(row!.atTotal).toBe(3);
    });

    it("caps the rule findings and the reviewer's location together", () => {
        const [, row] = buildStandardsLedger({
            standards: STANDARDS, changedFiles: ['src/a.ts'],
            findings: Array.from({ length: MAX_SUMMARY_SURVIVORS }, (_, i) => ({ ruleId: 'kind-switch', files: ['src/k.ts'], line: i + 1 })),
            review: [{ id: 'registry-as-data', verdict: 'fail', at: 'src/r.ts:9' }],
        });
        expect(row!.at).toHaveLength(MAX_SUMMARY_SURVIVORS);
        expect(row!.at).not.toContain('src/r.ts:9');
        expect(row!.atTotal).toBe(MAX_SUMMARY_SURVIVORS + 1);
    });

    it('a passing, pending or n/a row has no atTotal', () => {
        const rows = buildStandardsLedger({ standards: STANDARDS, findings: [], changedFiles: ['src/a.ts'] });
        for (const row of rows) expect(row).not.toHaveProperty('atTotal');
    });
});

describe('sessionStandardsLedger on a truncated report', () => {
    it('regression: 51 findings, the only kind-switch one past the 50 cap: registry-as-data is pending, never pass', () => {
        const findings = [...Array.from({ length: SESSION_FINDINGS_LIMIT }, (_, i) => sessionFinding('import-cycle', i + 1)), sessionFinding('kind-switch', 51)];
        const truncated = report(findings.slice(0, SESSION_FINDINGS_LIMIT), true);
        const rows = sessionStandardsLedger(truncated, STANDARDS);
        expect(rows.find((r) => r.id === 'registry-as-data')!.verdict).toBe('pending');
        expect(rows.find((r) => r.id === 'catch-reports')!.verdict).toBe('pending');
        expect(rows.find((r) => r.id === 'registry-as-data')!.undecided).toBe('truncated');
        expect(rows.find((r) => r.id === 'one-system')!.undecided).toBeUndefined();
        // The whole report (not truncated) decides it: the finding is in view, so the standard fails.
        expect(sessionStandardsLedger(report(findings, false), STANDARDS).find((r) => r.id === 'registry-as-data')!.verdict).toBe('fail');
    });

    it('keeps a failing row failing and a review-only row unchanged when truncated', () => {
        const rows = sessionStandardsLedger(report([sessionFinding('catch-swallowed', 2)], true), STANDARDS, [{ id: 'one-system', verdict: 'pass' }]);
        expect(rows.map((r) => r.verdict)).toEqual(['fail', 'pending', 'pass']);
    });

    it('leaves an untruncated report as built', () => {
        expect(sessionStandardsLedger(report([], false), STANDARDS).map((r) => r.verdict)).toEqual(['pass', 'pending', 'pending']);
    });
});

describe('staticSessionDelta limit', () => {
    const swallowing = (n: number): string => Array.from({ length: n }, (_, i) => `export function f${i}() { try { work(); } catch {} }`).join('\n') + '\n';
    const sides = (after: string) => ({ before: async () => 'export const a = 1;\n', after: async () => after });

    it('regression: caps at SESSION_FINDINGS_LIMIT by default and keeps every finding with ALL_SESSION_FINDINGS', async () => {
        const text = swallowing(SESSION_FINDINGS_LIMIT + 1);
        const capped = await staticSessionDelta(['src/x.ts'], sides(text));
        const whole = await staticSessionDelta(['src/x.ts'], sides(text), undefined, { limit: ALL_SESSION_FINDINGS });
        expect(capped.truncated).toBe(true);
        expect(capped.findings).toHaveLength(SESSION_FINDINGS_LIMIT);
        expect(whole.truncated).toBe(false);
        expect(whole.findings.length).toBeGreaterThan(SESSION_FINDINGS_LIMIT);
    });
});
