// @vitest-environment jsdom
/** The run card's standards slot: the host's line shows under the headline without expanding; no slot, no line. */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { RunDeltaCard } from './RunDeltaCard';
import { DEFAULT_RUN_DELTA_LABELS } from './labels';
import { worseDelta } from './fixtures';
import { DEFAULT_RUN_DELTA_HISTORY_LABELS } from './history/historyLabels';
import { StandardsLine } from './history/StandardsLine';

const L = DEFAULT_RUN_DELTA_LABELS;

describe('RunDeltaCard standards slot', () => {
    it('shows the standards line on the collapsed card', () => {
        const { getByTestId } = render(
            <RunDeltaCard
                delta={worseDelta()}
                labels={L}
                onOpenDetails={() => {}}
                standards={<StandardsLine rows={[{ id: 'one-system', verdict: 'pending', at: [] }]} labels={DEFAULT_RUN_DELTA_HISTORY_LABELS} />}
            />,
        );
        expect(getByTestId('run-delta-standards').textContent).toBe('Standards: none failing (1 awaiting review)');
    });

    it('regression: a host that hands no standards in draws no standards line', () => {
        const { queryByTestId } = render(<RunDeltaCard delta={worseDelta()} labels={L} onOpenDetails={() => {}} />);
        expect(queryByTestId('run-delta-standards')).toBeNull();
    });
});
