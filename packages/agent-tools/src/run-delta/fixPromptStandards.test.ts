import { describe, expect, it } from 'vitest';
import { FIX_PROMPT_MAX_LINES, fixTurnPrompt } from './fixPrompt.js';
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

describe('fixTurnPrompt with the standards handed in', () => {
    it('regression: lists each finding under the standard it fails, and an unmapped one under Other findings', () => {
        const r = report([
            finding({ ruleId: 'kind-switch', files: ['src/kinds.ts'], line: 42 }),
            finding({ ruleId: 'god-file-growth', files: ['src/big.ts'], line: 1 }),
            finding({ ruleId: 'import-cycle' }),
        ]);
        const lines = fixTurnPrompt(r, 1, 2, undefined, { standards })!.split('\n');
        /** The heading the finding of this rule is listed under: the nearest non-finding line above it. */
        const headingOf = (ruleId: string): string | undefined => {
            const at = lines.findIndex((l) => l.startsWith('- [') && l.includes(ruleId));
            return lines.slice(0, at).reverse().find((l) => !l.startsWith('- ['));
        };
        expect(headingOf('kind-switch')).toBe('registry-as-data FAIL:');
        expect(headingOf('god-file-growth')).toBe('one-reason FAIL:');
        expect(headingOf('import-cycle')).toBe('Other findings:');
        expect(lines.indexOf('Other findings:')).toBeGreaterThan(Math.max(lines.indexOf('registry-as-data FAIL:'), lines.indexOf('one-reason FAIL:')));
    });

    it('regression: without the standards the list is plain, with no FAIL heading', () => {
        const r = report([finding({ ruleId: 'kind-switch' }), finding({ ruleId: 'import-cycle', files: ['src/b.ts'] })]);
        const plain = fixTurnPrompt(r, 1, 2);
        expect(plain).not.toContain('FAIL:');
        expect(plain).not.toContain('Other findings:');
        expect(fixTurnPrompt(r, 1, 2, undefined, {})).toBe(plain);
    });

    it('regression: the 20-line cap counts only the findings, not the headings', () => {
        const many = Array.from({ length: 25 }, (_, i) => finding({ ruleId: i % 2 ? 'kind-switch' : 'import-cycle', files: [`src/f${i}.ts`] }));
        const text = fixTurnPrompt(report(many), 1, 2, undefined, { standards })!;
        expect(text.split('\n').filter((l) => l.startsWith('- ['))).toHaveLength(FIX_PROMPT_MAX_LINES);
        expect(text).toContain('registry-as-data FAIL:');
        expect(text).toContain('…and 5 more');
    });
});
