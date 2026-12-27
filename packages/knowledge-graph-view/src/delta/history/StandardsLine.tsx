/**
 * The engineering standards' ledger as ONE line of a run's card (D8 §2.5 item 2, the run's handback): the same words the history
 * row reads ({@link standardsText}, `runDelta.history.standards*`), in the card's muted body type. Props only; nothing to show
 * (no ledger handed in) renders nothing.
 */

import type { StandardsLedgerRow } from '@builderforce/agent-tools/run-delta';
import { cssVar } from '../../scene/themeColors';
import { TYPE } from '../../surface/ui/type';
import { defaultFormatNumber } from './formatters';
import type { RunDeltaHistoryLabels } from './historyLabels';
import { standardsText } from './standardsText';

export interface StandardsLineProps {
    rows: readonly StandardsLedgerRow[] | undefined;
    labels: Pick<RunDeltaHistoryLabels, 'standards' | 'standardsPassing' | 'standardsNoneFailing' | 'standardsFailingAt'>;
    formatNumber?: (value: number) => string;
}

export function StandardsLine({ rows, labels, formatNumber = defaultFormatNumber }: StandardsLineProps) {
    const text = standardsText(labels, rows, formatNumber);
    if (!text) return null;
    return (
        <p data-testid="run-delta-standards" style={{ ...TYPE.bodyMuted, margin: 0, minWidth: 0, overflowWrap: 'anywhere', color: cssVar('muted') }}>
            {text}
        </p>
    );
}
