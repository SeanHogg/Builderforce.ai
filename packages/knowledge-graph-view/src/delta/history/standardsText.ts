/**
 * The engineering standards' PASS/FAIL ledger as one line of a run delta history row (`RunDeltaSummary.standards`, run-delta's
 * `buildStandardsLedger`): "Standards: 2 failing (one-reason at src/a.ts:12 +3 more, dry)"; with none failing, "Standards:
 * none failing (3 awaiting review, 2 not measured)" while any standard is still `pending` — the reviewer has not answered it,
 * or (`undecided`) its rules did not measure or its findings were cut — and "Standards: all passing" only when every
 * applicable standard passed. An `n/a` row is neither. A summary stored before the ledger
 * existed, or one built without the standards handed in, has none: no line.
 *
 * Scanable on one line: each failing standard names its FIRST location only, and "+N more" counts the rest of its unique
 * locations — those the row stores past the first and those the ledger's cap left out (`atTotal`). A row stored before
 * `atTotal` existed counts `at` alone. A failure with no location (a reviewer's, without `at`) is its id alone.
 */

import type { StandardsLedgerRow } from '@builderforce/agent-tools/run-delta';
import { fillTemplate } from '../../template';
import type { RunDeltaHistoryLabels } from './historyLabels';

type StandardsTextLabels = Pick<RunDeltaHistoryLabels, 'standards' | 'standardsPassing' | 'standardsNoneFailing' | 'standardsFailingAt'>;

/** One failing standard: its id, its first location, and (the template's optional part) how many more unique locations it failed at. */
function failingEntry(labels: StandardsTextLabels, row: StandardsLedgerRow, formatNumber: (value: number) => string): string {
    const [first] = row.at;
    if (first === undefined) return row.id;
    const more = Math.max(row.atTotal ?? 0, row.at.length) - 1;
    return fillTemplate(labels.standardsFailingAt, { id: row.id, at: first, more: more > 0 ? formatNumber(more) : undefined });
}

export function standardsText(
    labels: StandardsTextLabels,
    rows: readonly StandardsLedgerRow[] | undefined,
    formatNumber: (value: number) => string,
): string | undefined {
    if (!rows) return undefined;
    const failing = rows.filter((row) => row.verdict === 'fail');
    if (failing.length > 0) {
        const ids = failing.map((row) => failingEntry(labels, row, formatNumber)).join(', ');
        return fillTemplate(labels.standards, { failing: formatNumber(failing.length), ids });
    }
    const pending = rows.filter((row) => row.verdict === 'pending');
    if (pending.length === 0) return labels.standardsPassing;
    const count = (undecided: StandardsLedgerRow['undecided']) => pending.filter((row) => row.undecided === undecided).length;
    const optional = (n: number) => (n > 0 ? formatNumber(n) : undefined);
    return fillTemplate(labels.standardsNoneFailing, {
        pending: formatNumber(count(undefined)), unmeasured: optional(count('not-measured')), truncated: optional(count('truncated')),
    });
}
