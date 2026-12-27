import { describe, expect, it } from 'vitest';
import type { StandardsLedgerRow } from '@builderforce/agent-tools/run-delta';
import { DEFAULT_RUN_DELTA_HISTORY_LABELS as labels } from './historyLabels';
import { standardsText } from './standardsText';

const plain = (n: number): string => String(n);
const row = (id: string, verdict: StandardsLedgerRow['verdict']): StandardsLedgerRow => ({ id, verdict, at: verdict === 'fail' ? ['src/a.ts:1'] : [] });

describe('standardsText', () => {
    it('is no line for a summary without a ledger', () => {
        expect(standardsText(labels, undefined, plain)).toBeUndefined();
    });

    it('says all passing only when every applicable standard passed; n/a rows are neither', () => {
        expect(standardsText(labels, [row('dry', 'pass'), row('i18n', 'n/a')], plain)).toBe('Standards: all passing');
    });

    it('regression: an all-pending ledger never says "all passing"', () => {
        const text = standardsText(labels, [row('one-system', 'pending'), row('search-first', 'pending')], plain);
        expect(text).toBe('Standards: none failing (2 awaiting review)');
        expect(text).not.toContain('all passing');
    });

    it('regression: a standard its rules did not measure, or whose findings were cut, is counted apart from those awaiting review', () => {
        const rows: StandardsLedgerRow[] = [
            row('one-system', 'pending'),
            { id: 'dry', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['duplicate-implementation'] },
            { id: 'layers', verdict: 'pending', at: [], undecided: 'not-measured', notMeasured: ['layer-boundary'] },
            { id: 'security', verdict: 'pending', at: [], undecided: 'truncated' },
        ];
        expect(standardsText(labels, rows, plain)).toBe('Standards: none failing (1 awaiting review, 2 not measured, 1 not fully read)');
        expect(standardsText(labels, rows.slice(1, 2), plain)).toBe('Standards: none failing (0 awaiting review, 1 not measured)');
    });

    it('regression: none failing with some pending names how many await review, through the host formatter', () => {
        const rows = [row('dry', 'pass'), row('one-system', 'pending'), row('i18n', 'n/a')];
        expect(standardsText(labels, rows, (n) => `#${n}`)).toBe('Standards: none failing (#1 awaiting review)');
    });

    it('regression: counts the failing standards and names each with its location, the count through the host formatter', () => {
        const rows = [row('one-reason', 'fail'), row('dry', 'pass'), row('registry-as-data', 'fail'), row('one-system', 'pending')];
        expect(standardsText(labels, rows, plain)).toBe('Standards: 2 failing (one-reason at src/a.ts:1, registry-as-data at src/a.ts:1)');
        expect(standardsText(labels, rows, (n) => `#${n}`)).toBe('Standards: #2 failing (one-reason at src/a.ts:1, registry-as-data at src/a.ts:1)');
    });

    it('regression: a capped row names its first location and "+N more" counts the rest of atTotal, through the host formatter', () => {
        const at = Array.from({ length: 20 }, (_, i) => `src/k.ts:${i + 1}`);
        const rows: StandardsLedgerRow[] = [{ id: 'registry-as-data', verdict: 'fail', at, atTotal: 27 }, { id: 'dry', verdict: 'fail', at: ['src/d.ts:4'], atTotal: 1 }];
        expect(standardsText(labels, rows, plain)).toBe('Standards: 2 failing (registry-as-data at src/k.ts:1 +26 more, dry at src/d.ts:4)');
        expect(standardsText(labels, rows, (n) => `#${n}`)).toBe('Standards: #2 failing (registry-as-data at src/k.ts:1 +#26 more, dry at src/d.ts:4)');
    });

    it('regression: an older row with no atTotal counts its stored locations', () => {
        const rows: StandardsLedgerRow[] = [{ id: 'catch-reports', verdict: 'fail', at: ['src/a.ts:2', 'src/b.ts:5', 'src/c.ts:9'] }];
        expect(standardsText(labels, rows, plain)).toBe('Standards: 1 failing (catch-reports at src/a.ts:2 +2 more)');
    });

    it('a reviewer failure with no location is its id alone', () => {
        const rows: StandardsLedgerRow[] = [{ id: 'one-system', verdict: 'fail', at: [], atTotal: 0 }];
        expect(standardsText(labels, rows, plain)).toBe('Standards: 1 failing (one-system)');
    });
});
