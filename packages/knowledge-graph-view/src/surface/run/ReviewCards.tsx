/** The Review tab's cards when no review is running: last review, what changed since, how it is kept current, past reviews, and what a review reads. */

import type { KnowledgeGraphLabels } from '../../labels';
import type { KnowledgeGraphSource, ReviewRunSummary, SyncStatus } from '../../types';
import { ReviewChangedCard } from './ReviewChangedCard';
import { ReviewKeepCard } from './ReviewKeepCard';
import { ReviewLastCard } from './ReviewLastCard';
import { ReviewPastCard } from './ReviewPastCard';
import { ReviewReadsCard } from './ReviewReadsCard';
import { finishedRuns } from './reviewCardsModel';
import { useReviewSchedule } from './useReviewSchedule';

export interface ReviewCardsProps {
    labels: KnowledgeGraphLabels;
    source?: KnowledgeGraphSource | undefined;
    rootId: string | null;
    /** The root's runs, newest first. */
    runs: readonly ReviewRunSummary[];
    /** Files changed since the last review (`useChangedSinceReview`). */
    changed: readonly string[];
    sync?: SyncStatus | null | undefined;
    onOpenRun(runId: string): void;
}

export function ReviewCards({ labels, source, rootId, runs, changed, sync, onOpenRun }: ReviewCardsProps) {
    const schedule = useReviewSchedule(source?.runs, rootId);
    const last = finishedRuns(runs)[0];
    return (
        <div data-testid="kg-review-cards" style={{ display: 'grid', gap: 16 }}>
            <ReviewLastCard labels={labels} runs={runs} />
            {last && <ReviewChangedCard labels={labels} changed={changed} />}
            {schedule && <ReviewKeepCard labels={labels} schedule={schedule} />}
            <ReviewPastCard labels={labels} runs={runs} onOpen={onOpenRun} />
            <ReviewReadsCard labels={labels} history={last?.history !== false} sync={sync} />
        </div>
    );
}
