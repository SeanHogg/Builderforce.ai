// @vitest-environment jsdom
/** The Review tab's resting cards: a review in hand (including one that is stopping) hides them; an idle one shows them. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import type { ReviewRun, ReviewState } from '../../useReviewRun';
import { ReviewTab } from './ReviewTab';

const review = (state: ReviewState) => ({ state, available: true } as unknown as ReviewRun);
const tab = (state: ReviewState) => render(
    <ReviewTab
        labels={L} review={review(state)} live={null} hostRunning={false} history={[]} root="vscode:ws" onDetails={() => undefined} onOpenRun={() => undefined}
        cards={{ labels: L, rootId: 'vscode:ws', runs: [], changed: [], onOpenRun: () => undefined }}
    />,
);

describe('ReviewTab: is a review active', () => {
    it('shows the resting cards when idle', () => {
        tab({ status: 'idle' });
        expect(screen.queryByTestId('kg-review-cards')).not.toBeNull();
    });

    it('treats a stopping review as active: no resting cards', () => {
        tab({ status: 'stopping', stoppedAt: Date.now() });
        expect(screen.queryByTestId('kg-review-cards')).toBeNull();
    });
});
