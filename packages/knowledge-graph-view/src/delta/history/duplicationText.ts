/**
 * The duplicates measurement as one line of a run delta history row (`RunDeltaSummary.duplication`, run-delta's
 * `duplicationCounts`): "Duplicate implementations 3 → 2 (touched scope 1 → 0) · unused exports 5 → 4", or "not measured"
 * when the run's duplicates analyzer did not run. A summary stored before the measurement existed has none: no line.
 */

import type { DuplicationCounts } from '@builderforce/run-delta';
import { fillTemplate } from '../../template';
import type { RunDeltaHistoryLabels } from './historyLabels';

export function duplicationText(
    labels: Pick<RunDeltaHistoryLabels, 'duplication' | 'duplicationNotMeasured'>,
    duplication: DuplicationCounts | undefined,
    formatNumber: (value: number) => string,
): string | undefined {
    if (!duplication) return undefined;
    if (!duplication.measured) return labels.duplicationNotMeasured;
    return fillTemplate(labels.duplication, {
        before: formatNumber(duplication.before.groups),
        after: formatNumber(duplication.after.groups),
        scopeBefore: formatNumber(duplication.scopeBefore.groups),
        scopeAfter: formatNumber(duplication.scopeAfter.groups),
        unusedBefore: formatNumber(duplication.before.unusedExports),
        unusedAfter: formatNumber(duplication.after.unusedExports),
    });
}
