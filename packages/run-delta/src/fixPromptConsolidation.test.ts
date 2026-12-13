import { describe, expect, it } from 'vitest';
import { actionableFindings, fixTurnPrompt } from './fixPrompt.js';
import { consolidationIntent } from './intent/consolidationIntent.js';
import type { SessionFinding } from './session.js';
import { dupFinding, reportWith } from './testing/duplicationFixtures.js';

const CONSOLIDATE = consolidationIntent('consolidate the date helpers');
const persistingGroup = () => dupFinding({ lineage: 'persisting', match: 'same-name', name: 'formatDate', members: [['src/a.ts', 10], ['src/b.ts', 20]] });

describe('fixTurnPrompt on a consolidation run', () => {
    it('regression: a consolidation run with a persisting duplicate group in scope gets a fix turn that lists the surviving copy and omits "not yours to fix"', () => {
        const report = reportWith([persistingGroup()], ['src/a.ts']);
        report.counts.persisting = 1;
        const text = fixTurnPrompt(report, 1, 4, CONSOLIDATE)!;
        expect(text).not.toBeNull();
        expect(text).toContain('src/a.ts:10, src/b.ts:20');
        expect(text).toContain('"formatDate"');
        expect(text).toContain('DELETE the others');
        expect(text).not.toContain('not yours to fix');
        expect(text.split('\n').at(-1)).toBe(
            'Duplicate implementations in measured packages: 1 → 1 (touched files 1 → 1); copy-paste clones 0 → 0; unused exports 0 → 0; unused files 0 → 0.',
        );
    });

    it('regression: a non-consolidation run with only a persisting duplicate gets no fix turn', () => {
        const report = reportWith([persistingGroup()], ['src/a.ts']);
        expect(fixTurnPrompt(report, 1, 2)).toBeNull();
        expect(fixTurnPrompt(report, 1, 2, consolidationIntent('fix the login bug'))).toBeNull();
    });

    it('regression: the last round demands the measured line and survivors reported as not done', () => {
        const text = fixTurnPrompt(reportWith([persistingGroup()], ['src/a.ts']), 4, 4, CONSOLIDATE)!;
        expect(text).toContain('quote the measured duplicate-implementation line');
        expect(text).toContain('NOT done');
        expect(text).toContain('never report the consolidation as complete');
    });

    it('is null on a consolidation run once no copy survives', () => {
        const report = reportWith([dupFinding({ lineage: 'resolved', members: [['src/a.ts', 1], ['src/b.ts', 2]] })], ['src/a.ts']);
        expect(fixTurnPrompt(report, 1, 4, CONSOLIDATE)).toBeNull();
    });

    it('says duplication could not be measured, and the answer must say so, when a prompt is produced unmeasured', () => {
        const report = reportWith([dupFinding({ lineage: 'introduced', members: [['src/a.ts', 1], ['src/b.ts', 2]] })], undefined, false);
        const text = fixTurnPrompt(report, 1, 4, CONSOLIDATE)!;
        expect(text).toContain('could not be measured');
        expect(text).toContain('not measured (duplicates analyzer did not run)');
    });

    it('lists the copies the task names first', () => {
        const other = dupFinding({ lineage: 'persisting', name: 'other', members: [['src/x.ts', 1], ['src/y.ts', 2]] });
        const text = fixTurnPrompt(reportWith([other, persistingGroup()]), 1, 4, consolidationIntent('consolidate `formatDate`'))!;
        expect(text.indexOf('formatDate')).toBeLessThan(text.indexOf('src/x.ts'));
    });
});

describe('fixTurnPrompt duplicate and unused findings', () => {
    it('a fresh duplicate-implementation is actionable without any consolidation intent', () => {
        const report = reportWith([dupFinding({ lineage: 'introduced', members: [['src/a.ts', 1], ['src/b.ts', 2]] })], ['src/a.ts']);
        expect(fixTurnPrompt(report, 1, 2)).toContain('duplicate-implementation');
    });

    it('regression: a fresh unused export is actionable even at info severity', () => {
        const finding: SessionFinding = {
            ruleId: 'unused-export', dimension: 'ilities.maintainability', severity: 'info', lineage: 'introduced', files: ['src/a.ts'],
            params: {}, blocking: false, confidence: 'measured',
        };
        const report = { ...reportWith([]), findings: [finding] };
        expect(actionableFindings(report)).toHaveLength(1);
        expect(fixTurnPrompt(report, 1, 2)).toContain('unused-export');
    });
});
