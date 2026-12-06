import { describe, expect, it } from 'vitest';
import { actionableFindings, FIX_PROMPT_MAX_LINES, fixTurnPrompt } from './fixPrompt.js';
import type { SessionDeltaReport, SessionFinding } from './session.js';

const finding = (over: Partial<SessionFinding> = {}): SessionFinding => ({
    ruleId: 'import-cycle', dimension: 'architecture', severity: 'warn', lineage: 'introduced', files: ['src/a.ts'], line: 3,
    params: { size: 2 }, blocking: false, confidence: 'measured', ...over,
});
const report = (findings: SessionFinding[], persisting = 0): SessionDeltaReport => ({
    runId: 'r', headline: 'worse', blocking: [], changedFiles: ['src/a.ts'], findings, truncated: false,
    counts: { introduced: findings.length, changed: 0, resolved: 0, persisting }, analyzers: [],
});

describe('fixTurnPrompt', () => {
    it('is null when only info findings exist', () => {
        const r = report([finding({ severity: 'info' })], 5);
        expect(actionableFindings(r)).toEqual([]);
        expect(fixTurnPrompt(r, 1, 2)).toBeNull();
    });

    it('is null for an empty report (persisting problems alone are never work)', () => {
        expect(fixTurnPrompt(report([], 7), 1, 2)).toBeNull();
    });

    it('caps the list at 20 lines and counts the rest', () => {
        const many = Array.from({ length: 25 }, (_, i) => finding({ files: [`src/f${i}.ts`] }));
        const text = fixTurnPrompt(report(many), 1, 2)!;
        expect(text.split('\n').filter((l) => l.startsWith('- ['))).toHaveLength(FIX_PROMPT_MAX_LINES);
        expect(text).toContain('…and 5 more');
    });

    it('adds the cannot-fix wording only on the last round', () => {
        const r = report([finding()]);
        expect(fixTurnPrompt(r, 1, 2)).not.toContain('say which and why');
        expect(fixTurnPrompt(r, 2, 2)).toContain('say which and why in your final answer');
    });

    it('lists blocking findings first', () => {
        const text = fixTurnPrompt(report([finding({ ruleId: 'warn-rule' }), finding({ ruleId: 'block-rule', blocking: true, severity: 'error' })]), 1, 2)!;
        expect(text.indexOf('block-rule')).toBeLessThan(text.indexOf('warn-rule'));
    });

    it('mentions persisting problems only as a count', () => {
        const text = fixTurnPrompt(report([finding()], 4), 1, 2)!;
        expect(text).toContain('4 older problems');
        expect(text).toContain('src/a.ts:3');
    });

    it('regression: a blocking info finding still warrants a fix turn', () => {
        expect(actionableFindings(report([finding({ severity: 'info', blocking: true })]))).toHaveLength(1);
    });
});
