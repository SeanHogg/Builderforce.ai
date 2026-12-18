import { describe, expect, it } from 'vitest';
import { fixTurnPrompt } from './fixPrompt.js';
import type { SessionDeltaReport, SessionFinding } from './session.js';
import type { LedgerStandard } from './standardsLedger.js';

const standards: readonly LedgerStandard[] = [
    { id: 'one-reason', decidedBy: { kind: 'rules+review', ruleIds: ['god-file-growth'] } },
    { id: 'registry-as-data', decidedBy: { kind: 'rules+review', ruleIds: ['kind-switch'] } },
];

const finding = (over: Partial<SessionFinding> = {}): SessionFinding => ({
    ruleId: 'import-cycle', dimension: 'quality', severity: 'warn', lineage: 'introduced', files: ['src/a.ts'], line: 3,
    params: {}, blocking: false, confidence: 'measured', ...over,
});
const report = (findings: SessionFinding[]): SessionDeltaReport => ({
    runId: 'r', headline: 'worse', blocking: [], changedFiles: ['src/a.ts'], findings, truncated: false,
    counts: { introduced: findings.length, changed: 0, resolved: 0, persisting: 0 }, analyzers: [],
});
const headings = (text: string): string[] => text.split('\n').filter((l) => l.endsWith('FAIL:') || l === 'Other findings:');

describe('fixTurnPrompt group order', () => {
    it('regression: the group holding a blocking finding is listed before a group of warnings that appeared first', () => {
        // A report out of severity order (a host may hand one in): the warn group comes first, the blocking group second.
        const r = report([
            finding({ ruleId: 'god-file-growth', severity: 'warn', files: ['src/big.ts'] }),
            finding({ ruleId: 'kind-switch', severity: 'error', blocking: true, files: ['src/kinds.ts'] }),
        ]);
        expect(headings(fixTurnPrompt(r, 1, 2, undefined, { standards })!)).toEqual(['registry-as-data FAIL:', 'one-reason FAIL:']);
    });

    it('regression: ungrouped findings holding an error come before a named group of warnings', () => {
        const r = report([
            finding({ ruleId: 'kind-switch', severity: 'warn' }),
            finding({ ruleId: 'import-cycle', severity: 'error', files: ['src/b.ts'] }),
        ]);
        expect(headings(fixTurnPrompt(r, 1, 2, undefined, { standards })!)).toEqual(['Other findings:', 'registry-as-data FAIL:']);
    });

    it('keeps first-appearance order, ungrouped last, among groups of equal urgency', () => {
        const r = report([
            finding({ ruleId: 'import-cycle' }),
            finding({ ruleId: 'god-file-growth', files: ['src/big.ts'] }),
            finding({ ruleId: 'kind-switch', files: ['src/kinds.ts'] }),
        ]);
        expect(headings(fixTurnPrompt(r, 1, 2, undefined, { standards })!)).toEqual(['one-reason FAIL:', 'registry-as-data FAIL:', 'Other findings:']);
    });
});
