// @vitest-environment jsdom
/** The Review tab's cards: the last review, what changed, the keep-it-current choice bound to the host, the past reviews with their score, and what a review reads. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import type { KnowledgeGraphSource, ReviewKeep, ReviewRunsPort } from '../../types';
import { ReviewCards } from './ReviewCards';
import { finishedRun, summaryOf } from './runFixture';

const W = L.surface.run.reviewCards;

const RUN = summaryOf(finishedRun({ id: 'r2', maintainability: 72, missing: 3 }));
const FIRST = summaryOf(finishedRun({ id: 'r1', startedAt: RUN.startedAt - 86_400_000, endedAt: RUN.startedAt - 86_400_000 + 60_000, updatedAt: RUN.startedAt - 86_400_000 + 60_000 }));

function port(keep: ReviewKeep = 'ask') {
    const runs = {
        getSchedule: vi.fn(async (_rootId: string): Promise<ReviewKeep> => keep),
        setSchedule: vi.fn(async (_rootId: string, _keep: ReviewKeep): Promise<void> => undefined),
    } as unknown as ReviewRunsPort;
    return { runs, source: { runs } as unknown as KnowledgeGraphSource };
}

const cards = (over: Partial<Parameters<typeof ReviewCards>[0]> = {}) => render(
    <ReviewCards labels={L} rootId="vscode:ws" runs={[RUN, FIRST]} changed={[]} onOpenRun={() => undefined} {...over} />,
);

describe('the review cards', () => {
    it('says what the last review was, and that nothing changed since', () => {
        cards();
        const last = screen.getByTestId('kg-review-last');
        // The fixture run is a forced one (a re-review): a full review, 10 files, 20 s.
        expect(within(last).getByText(/Full review · 10 files · took 20 s/)).toBeTruthy();
        expect(within(screen.getByTestId('kg-review-changed')).getByText(W.changedNone)).toBeTruthy();
    });

    it('lists the files changed since the last review', () => {
        cards({ changed: ['src/a.ts', 'src/b.ts'] });
        const changed = screen.getByTestId('kg-review-changed');
        expect(within(changed).getByText('src/a.ts')).toBeTruthy();
        expect(within(changed).getByText('src/b.ts')).toBeTruthy();
        expect(within(changed).queryByText(W.changedNone)).toBeNull();
    });

    it('shows each past review with its maintainability and what is missing, and a plain note for a record with no score', () => {
        cards();
        const past = screen.getByTestId('kg-review-past');
        expect(within(past).getByText('maintainability 72 · 3 missing')).toBeTruthy();
        expect(within(past).getByText(W.pastNoScore)).toBeTruthy();
    });

    it('offers the three ways to keep it current, reads the saved one and saves a new choice through the port', async () => {
        const { runs, source } = port('night');
        cards({ source });
        const group = await screen.findByRole('radiogroup', { name: W.keepLabel });
        await waitFor(() => expect((within(group).getByRole('radio', { name: new RegExp(W.keepNight) }) as HTMLInputElement).checked).toBe(true));
        expect(within(group).getAllByRole('radio')).toHaveLength(3);
        fireEvent.click(within(group).getByRole('radio', { name: new RegExp(W.keepCommit) }));
        expect(runs.setSchedule).toHaveBeenCalledWith('vscode:ws', 'commit');
        expect(await screen.findByText(W.keepSaved)).toBeTruthy();
    });

    it('says when the choice could not be saved', async () => {
        const { runs, source } = port();
        (runs.setSchedule as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('no'));
        cards({ source });
        fireEvent.click(await screen.findByRole('radio', { name: new RegExp(W.keepNight) }));
        expect(await screen.findByText(W.keepFailed)).toBeTruthy();
    });

    it('shows no keep-it-current card when the host keeps no schedule', () => {
        cards({ source: { runs: {} } as unknown as KnowledgeGraphSource });
        expect(screen.queryByTestId('kg-review-keep')).toBeNull();
    });

    it('says whether commit history is read, from the last review', () => {
        const { rerender } = cards();
        expect(within(screen.getByTestId('kg-review-reads')).getByText(W.readsHistoryOn)).toBeTruthy();
        rerender(<ReviewCards labels={L} rootId="vscode:ws" runs={[{ ...RUN, history: false }]} changed={[]} onOpenRun={() => undefined} />);
        expect(within(screen.getByTestId('kg-review-reads')).getByText(W.readsHistoryOff)).toBeTruthy();
    });
});
