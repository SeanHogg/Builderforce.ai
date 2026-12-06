// @vitest-environment jsdom
/** The run card's code-size line: shown for a work run's record, absent for a chat run's, in the host's own words and number format. */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { RunDeltaCard } from './RunDeltaCard';
import { DEFAULT_RUN_DELTA_LABELS } from './labels';
import { worseDelta } from './fixtures';

const L = DEFAULT_RUN_DELTA_LABELS;
const SIZE = { beforeLines: 12_340, afterLines: 12_100, beforeGodFiles: 3, afterGodFiles: 2 };

describe('RunDeltaCard code size', () => {
    it('shows "Code: X → Y lines (−N, −%)" under the headline, without expanding', () => {
        const { getByTestId } = render(<RunDeltaCard delta={worseDelta()} labels={L} codeSize={SIZE} formatNumber={(n) => n.toLocaleString('en-US')} onOpenDetails={() => {}} />);
        expect(getByTestId('run-delta-code-size').textContent).toBe('Code: 12,340 → 12,100 lines (−240, −1.9%)');
    });

    it('regression: a card with no codeSize (a chat run) draws no code-size line', () => {
        const { queryByTestId } = render(<RunDeltaCard delta={worseDelta()} labels={L} onOpenDetails={() => {}} />);
        expect(queryByTestId('run-delta-code-size')).toBeNull();
    });

    it('wraps instead of overflowing and reads its colour from the theme variable', () => {
        const { getByTestId } = render(<RunDeltaCard delta={worseDelta()} labels={L} codeSize={SIZE} onOpenDetails={() => {}} />);
        const style = (getByTestId('run-delta-code-size') as HTMLElement).style;
        expect(style.overflowWrap).toBe('anywhere');
        expect(style.minWidth).toBe('0px');
        expect(style.color).toContain('var(--');
    });
});
