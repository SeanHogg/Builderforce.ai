/**
 * The duplicates measurement as one line of a run delta history row (`RunDeltaSummary.duplication`, run-delta's
 * `duplicationCounts`): "Duplicate implementations 3 → 2 (touched scope 1 → 0) · unused exports 5 → 4", or "not measured"
 * when the run's duplicates analyzer did not run. A summary stored before the measurement existed has none: no line.
 * A touched file measured only in part (`partialInScope`) could hide a duplicate, so the line names it, never silent.
 */

import type { DuplicationCounts } from '@builderforce/run-delta';
import { fillTemplate } from '../../template';
import { DEFAULT_RUN_DELTA_HISTORY_LABELS, type RunDeltaHistoryLabels } from './historyLabels';

type DuplicationLabels = Pick<RunDeltaHistoryLabels, 'duplication' | 'duplicationNotMeasured'> & {
    /** `{paths}`: the touched files measured only in part, comma-separated. */
    duplicationPartlyMeasured?: string;
};

export function duplicationText(
    labels: DuplicationLabels,
    duplication: DuplicationCounts | undefined,
    formatNumber: (value: number) => string,
): string | undefined {
    if (!duplication) return undefined;
    if (!duplication.measured) return labels.duplicationNotMeasured;
    const line = fillTemplate(labels.duplication, {
        before: formatNumber(duplication.before.groups),
        after: formatNumber(duplication.after.groups),
        scopeBefore: formatNumber(duplication.scopeBefore.groups),
        scopeAfter: formatNumber(duplication.scopeAfter.groups),
        unusedBefore: formatNumber(duplication.before.unusedExports),
        unusedAfter: formatNumber(duplication.after.unusedExports),
    });
    const partly = duplication.partialInScope ?? [];
    if (partly.length === 0) return line;
    return `${line} · ${fillTemplate(labels.duplicationPartlyMeasured ?? DEFAULT_RUN_DELTA_HISTORY_LABELS.duplicationPartlyMeasured, { paths: partly.join(', ') })}`;
}
