/**
 * The Run button beside the review chip (design prototype `#runBtn`): "Review this project" / "Update review" / "Review again" / "Stop". It starts through the
 * review machine with the plan answered yes (the person pressed the button that says what it does, so there is no confirm step) and stops the review in hand,
 * or the host's own run (a scheduled one) through the runs port.
 */

import type { KnowledgeGraphLabels } from '../labels';
import { cssVar } from '../scene/themeColors';
import type { KnowledgeGraphSource, StoredReviewRun } from '../types';
import type { ReviewRun } from '../useReviewRun';
import { runActionOf, reviewRequestOf } from './reviewRunAction';
import type { SyncPill } from './syncPill';
import { ghostButtonStyle } from './ui';

export interface ReviewRunButtonProps {
    labels: KnowledgeGraphLabels;
    review: ReviewRun;
    pill: SyncPill;
    rootId: string | null;
    reviewed: boolean;
    changed: number;
    /** The live run record: a review the host runs itself is stopped through the runs port by its id. */
    run: StoredReviewRun | null;
    source: KnowledgeGraphSource;
}

const BUSY = new Set<SyncPill['kind']>(['counting', 'ready', 'running', 'stopping']);

export function ReviewRunButton({ labels, review, pill, rootId, reviewed, changed, run, source }: ReviewRunButtonProps) {
    if (!review.available) return null;
    const busy = BUSY.has(pill.kind);
    const action = runActionOf({ labels, busy, reviewed, changed });
    const ownActive = review.state.status === 'planning' || review.state.status === 'confirm' || review.state.status === 'running';
    const press = () => {
        if (action.kind !== 'stop') { review.start(reviewRequestOf(rootId, { force: action.force }), { autoConfirm: true }); return; }
        if (ownActive) review.stop();
        else if (run && run.endedAt === undefined && source.runs) void source.runs.stop(run.id).catch(() => undefined);
    };
    const style = {
        ...ghostButtonStyle(false, false), border: `1px solid ${action.primary ? cssVar('accent') : cssVar('border')}`,
        ...(action.primary ? { background: cssVar('accent'), color: cssVar('onAccent') } : null),
        minHeight: 24, flex: '0 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%',
    } as const;
    return (
        <button type="button" data-testid="kg-run-button" data-action={action.kind} title={action.title} aria-label={`${action.label}. ${action.title}`} onClick={press} style={style}>
            {action.label}
        </button>
    );
}
