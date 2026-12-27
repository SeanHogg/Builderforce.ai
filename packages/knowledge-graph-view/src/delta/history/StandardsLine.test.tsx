// @vitest-environment jsdom
/** The ONE standards line a run's card shows: the history row's words, through the host's number format; no ledger, no line. */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import type { StandardsLedgerRow } from '@builderforce/agent-tools/run-delta';
import { DEFAULT_RUN_DELTA_HISTORY_LABELS as H } from './historyLabels';
import { StandardsLine } from './StandardsLine';

const FAILING: StandardsLedgerRow[] = [{ id: 'dry', verdict: 'fail', at: ['src/a.ts:3', 'src/b.ts:9'], atTotal: 2 }, { id: 'i18n', verdict: 'n/a', at: [] }];

describe('StandardsLine', () => {
    it('regression: a summary without a ledger (stored before it existed) draws no line', () => {
        const { container } = render(<StandardsLine rows={undefined} labels={H} />);
        expect(container.firstChild).toBeNull();
    });

    it('reads the ledger in the history row\'s words, counts through the host formatter', () => {
        const { getByTestId } = render(<StandardsLine rows={FAILING} labels={H} formatNumber={(n) => `#${n}`} />);
        expect(getByTestId('run-delta-standards').textContent).toBe('Standards: #1 failing (dry at src/a.ts:3 +#1 more)');
    });

    it('wraps instead of overflowing and reads its colour from the theme variable', () => {
        const { getByTestId } = render(<StandardsLine rows={FAILING} labels={H} />);
        const style = (getByTestId('run-delta-standards') as HTMLElement).style;
        expect(style.overflowWrap).toBe('anywhere');
        expect(style.minWidth).toBe('0px');
        expect(style.color).toContain('var(--');
    });
});
