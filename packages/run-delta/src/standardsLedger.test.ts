/**
 * The engineering standards registry (agent-tools `ENGINEERING_STANDARDS`) and this package's ledger, held together.
 *
 * A RELATIVE import on purpose (the precedent is `analyzerShape.test.ts`): agent-tools imports this package, so a package
 * specifier would be a source-package cycle, and a new edge every run-delta consumer had to alias, for a test.
 */

import { describe, expect, it } from 'vitest';
import { ENGINEERING_STANDARDS } from '../../agent-tools/src/standards/engineeringStandards.js';
import { ANALYZER_RULES } from './registry/analyzers.js';
import { DEFAULT_REGISTRIES } from './registry/defaults.js';
import { BUILT_IN_RULES } from './rules/index.js';
import { buildStandardsLedger, findingAt, ledgerRuleIds, standardsByRule, type LedgerFinding, type LedgerStandard } from './standardsLedger.js';

const rulesStandard: LedgerStandard = { id: 'layers', decidedBy: { kind: 'rules', ruleIds: ['layer-boundary'] } };
const reviewStandard: LedgerStandard = { id: 'one-system', decidedBy: { kind: 'review' } };
const bothStandard: LedgerStandard = { id: 'one-reason', decidedBy: { kind: 'rules+review', ruleIds: ['god-file-growth'] } };
const uiStandard: LedgerStandard = { id: 'i18n', decidedBy: { kind: 'rules', ruleIds: ['hardcoded-ui-string'] }, appliesTo: 'ui' };

const finding = (ruleId: string, file = 'src/a.ts', line?: number): LedgerFinding => ({ ruleId, files: [file], ...(line !== undefined ? { line } : {}) });

describe('ENGINEERING_STANDARDS is the ledger registry', () => {
    it('every rule id it names is a registered run-delta rule or analyzer kind', () => {
        const known = new Set([...BUILT_IN_RULES.map((r) => r.id), ...ANALYZER_RULES.flatMap((r) => Object.keys(r.kinds))]);
        const named = ENGINEERING_STANDARDS.flatMap((s) => ('ruleIds' in s.decidedBy ? s.decidedBy.ruleIds : []));
        const missing = [...new Set(named.filter((id) => !known.has(id)))];
        expect(missing).toEqual([]);
    });

    it('is structurally a list of ledger standards', () => {
        const standards: readonly LedgerStandard[] = ENGINEERING_STANDARDS;
        expect(standards.length).toBeGreaterThan(0);
    });
});

describe('findingAt', () => {
    it('is file:line, the file alone without a line, and unknown file without a file', () => {
        expect(findingAt(finding('x', 'src/a.ts', 4))).toBe('src/a.ts:4');
        expect(findingAt(finding('x', 'src/a.ts'))).toBe('src/a.ts');
        expect(findingAt({ ruleId: 'x', files: [] })).toBe('unknown file');
    });
});

describe('buildStandardsLedger', () => {
    const changedFiles = ['src/a.ts'];

    it('regression: a rules standard passes with no finding of its rules', () => {
        const rows = buildStandardsLedger({ standards: [rulesStandard], findings: [finding('other-rule')], changedFiles });
        expect(rows).toEqual([{ id: 'layers', verdict: 'pass', at: [] }]);
    });

    it('regression: a rules standard fails at each finding file:line', () => {
        const rows = buildStandardsLedger({ standards: [rulesStandard], findings: [finding('layer-boundary', 'src/a.ts', 42)], changedFiles });
        expect(rows).toEqual([{ id: 'layers', verdict: 'fail', at: ['src/a.ts:42'], atTotal: 1 }]);
    });

    it('regression: a review standard is pending with no review', () => {
        expect(buildStandardsLedger({ standards: [reviewStandard], findings: [], changedFiles })).toEqual([{ id: 'one-system', verdict: 'pending', at: [] }]);
    });

    it('regression: a review standard takes the reviewer pass, and its fail with where', () => {
        expect(buildStandardsLedger({ standards: [reviewStandard], findings: [], changedFiles, review: [{ id: 'one-system', verdict: 'pass' }] }))
            .toEqual([{ id: 'one-system', verdict: 'pass', at: [] }]);
        expect(buildStandardsLedger({ standards: [reviewStandard], findings: [], changedFiles, review: [{ id: 'one-system', verdict: 'fail', at: 'src/b.ts:9' }] }))
            .toEqual([{ id: 'one-system', verdict: 'fail', at: ['src/b.ts:9'], atTotal: 1 }]);
    });

    it('regression: a review standard the review does not answer stays pending', () => {
        const rows = buildStandardsLedger({ standards: [reviewStandard], findings: [], changedFiles, review: [{ id: 'other', verdict: 'pass' }] });
        expect(rows).toEqual([{ id: 'one-system', verdict: 'pending', at: [] }]);
    });

    it('regression: a rules+review standard fails on a rule finding even when the reviewer passed it', () => {
        const rows = buildStandardsLedger({
            standards: [bothStandard], findings: [finding('god-file-growth', 'src/big.ts', 1)], changedFiles, review: [{ id: 'one-reason', verdict: 'pass' }],
        });
        expect(rows).toEqual([{ id: 'one-reason', verdict: 'fail', at: ['src/big.ts:1'], atTotal: 1 }]);
    });

    it('regression: a ui standard is n/a when no UI file changed, and decided when one did', () => {
        const uiFile = 'frontend/src/components/Card.tsx';
        expect(DEFAULT_REGISTRIES.ui.include.length).toBeGreaterThan(0);
        expect(buildStandardsLedger({ standards: [uiStandard], findings: [], changedFiles }))
            .toEqual([{ id: 'i18n', verdict: 'n/a', at: [] }]);
        expect(buildStandardsLedger({ standards: [uiStandard], findings: [finding('hardcoded-ui-string', uiFile, 3)], changedFiles: [uiFile] }))
            .toEqual([{ id: 'i18n', verdict: 'fail', at: [`${uiFile}:3`], atTotal: 1 }]);
        expect(buildStandardsLedger({ standards: [uiStandard], findings: [], changedFiles: [uiFile] }))
            .toEqual([{ id: 'i18n', verdict: 'pass', at: [] }]);
    });

    it('regression: a UI rule finding on a file only a repo-widened UI glob names fails the standard, never n/a', () => {
        const widened = 'apps/portal/views/cardLabels.ts';
        expect(buildStandardsLedger({ standards: [uiStandard], findings: [finding('hardcoded-ui-string', widened, 3)], changedFiles: [widened] }))
            .toEqual([{ id: 'i18n', verdict: 'fail', at: [`${widened}:3`], atTotal: 1 }]);
    });

    it('regression: the UI globs handed in (the repo config) decide applicability', () => {
        const widened = 'apps/portal/views/cardLabels.ts';
        const ui = { include: [...DEFAULT_REGISTRIES.ui.include, 'apps/portal/views/**'], exclude: DEFAULT_REGISTRIES.ui.exclude };
        expect(buildStandardsLedger({ standards: [uiStandard], findings: [], changedFiles: [widened] })).toEqual([{ id: 'i18n', verdict: 'n/a', at: [] }]);
        expect(buildStandardsLedger({ standards: [uiStandard], findings: [], changedFiles: [widened], ui })).toEqual([{ id: 'i18n', verdict: 'pass', at: [] }]);
    });

    it('regression: a clean rules standard one of whose rules did not measure is pending / not-measured, naming the rule', () => {
        expect(buildStandardsLedger({ standards: [rulesStandard], findings: [], changedFiles, unmeasured: ['layer-boundary', 'other'] }))
            .toEqual([{ id: 'layers', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['layer-boundary'] }]);
        expect(buildStandardsLedger({ standards: [rulesStandard], findings: [finding('layer-boundary', 'src/a.ts', 2)], changedFiles, unmeasured: ['layer-boundary'] })[0]!.verdict)
            .toBe('fail');
    });

    it('regression: a rules+review standard with unmeasured rules is not passed by the reviewer alone', () => {
        const rows = buildStandardsLedger({
            standards: [bothStandard], findings: [], changedFiles, review: [{ id: 'one-reason', verdict: 'pass' }], unmeasured: ['god-file-growth'],
        });
        expect(rows).toEqual([{ id: 'one-reason', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['god-file-growth'] }]);
    });

    it('regression: truncated findings leave a clean rules standard pending / truncated, and never touch a review-only one', () => {
        expect(buildStandardsLedger({ standards: [rulesStandard, reviewStandard], findings: [], changedFiles, truncated: true })).toEqual([
            { id: 'layers', verdict: 'pending', at: [], undecided: 'truncated' },
            { id: 'one-system', verdict: 'pending', at: [] },
        ]);
    });
});

describe('ledgerRuleIds', () => {
    it('is every rule id the standards name, once', () => {
        expect(ledgerRuleIds([rulesStandard, bothStandard, reviewStandard, rulesStandard])).toEqual(['layer-boundary', 'god-file-growth']);
    });
});

describe('standardsByRule', () => {
    it('maps duplicate-implementation to both search-first and dry', () => {
        expect(standardsByRule(ENGINEERING_STANDARDS).get('duplicate-implementation')).toEqual(['search-first', 'dry']);
    });
});
