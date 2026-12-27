import { describe, expect, it } from 'vitest';
import { staticSessionDelta } from './staticSession.js';
import { sessionStandardsLedger } from './summary.js';
import { ledgerRuleIds, type LedgerStandard } from './standardsLedger.js';

const STANDARDS: LedgerStandard[] = [
    { id: 'catch-reports', decidedBy: { kind: 'rules', ruleIds: ['catch-swallowed'] } },
    { id: 'one-system', decidedBy: { kind: 'review' } },
];
const coverage = { coverage: ledgerRuleIds(STANDARDS) };

describe('sessionStandardsLedger', () => {
    it('fails a rules standard on a fresh actionable finding of a static session, at its file:line', async () => {
        const report = await staticSessionDelta(['src/x.ts'], {
            before: async () => 'export const a = 1;\n',
            after: async () => 'export const a = 1;\ntry { work(); } catch {}\n',
        }, undefined, coverage);
        expect(sessionStandardsLedger(report, STANDARDS)).toEqual([
            { id: 'catch-reports', verdict: 'fail', at: ['src/x.ts:2'], atTotal: 1 },
            { id: 'one-system', verdict: 'pending', at: [] },
        ]);
    });

    it('passes the rules and leaves reviewed standards pending when nothing changed', async () => {
        const report = await staticSessionDelta(['src/x.ts'], { before: async () => 'a;\n', after: async () => 'a;\n' }, undefined, coverage);
        expect(sessionStandardsLedger(report, STANDARDS).map((row) => row.verdict)).toEqual(['pass', 'pending']);
    });

    it("takes the reviewer's answers when given", async () => {
        const report = await staticSessionDelta([], { before: async () => null, after: async () => null }, undefined, coverage);
        expect(sessionStandardsLedger(report, STANDARDS, [{ id: 'one-system', verdict: 'pass' }]).map((row) => row.verdict)).toEqual(['pass', 'pass']);
    });

    it('regression: a report that does not state its coverage vouches for no rule, so a clean rules standard is not measured', async () => {
        const report = await staticSessionDelta(['src/x.ts'], { before: async () => 'a;\n', after: async () => 'a;\n' });
        expect(sessionStandardsLedger(report, STANDARDS)[0])
            .toEqual({ id: 'catch-reports', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['catch-swallowed'] });
    });

    it('regression: a static session without its analyzers leaves dry and dead-code not measured, never a would-be pass', async () => {
        const standards: LedgerStandard[] = [
            { id: 'dry', decidedBy: { kind: 'rules', ruleIds: ['duplicate-implementation', 'clone-group'] } },
            { id: 'dead-code', decidedBy: { kind: 'rules', ruleIds: ['unused-export', 'unused-file', 'unused-dependency'] } },
            { id: 'layers', decidedBy: { kind: 'rules', ruleIds: ['layer-boundary'] } },
        ];
        const report = await staticSessionDelta(['src/x.ts'], { before: async () => 'a;\n', after: async () => 'b;\n' }, undefined, { coverage: ledgerRuleIds(standards) });
        expect(sessionStandardsLedger(report, standards)).toEqual([
            { id: 'dry', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['duplicate-implementation', 'clone-group'] },
            { id: 'dead-code', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['unused-export', 'unused-file', 'unused-dependency'] },
            { id: 'layers', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['layer-boundary'] },
        ]);
    });

    it('regression: a truncated report leaves a measured, clean rules standard undecided as truncated', async () => {
        const report = await staticSessionDelta(['src/x.ts'], { before: async () => 'a;\n', after: async () => 'a;\n' }, undefined, coverage);
        expect(sessionStandardsLedger({ ...report, truncated: true }, STANDARDS)[0]).toEqual({ id: 'catch-reports', verdict: 'pending', at: [], undecided: 'truncated' });
    });
});
