/**
 * The Run button beside the review chip (design prototype `#runBtn`): "Review this project" / "Update review" / "Review again" / "Stop". It starts through the
 * review machine with the plan answered yes (the person pressed the button that says what it does, so there is no confirm step) and stops the review in hand,
 * or the host's own run (a scheduled one) through the runs port.
 */

import type { KnowledgeGraphLabels } from '../labels';
import { cssVar } from '../scene/themeColors';
import { useRenderTrace } from '../renderTrace';
import type { KnowledgeGraphSource, ReviewTarget, StoredReviewRun } from '../types';
import { isReviewActive, type ReviewRun } from '../useReviewRun';
import { runActionOf, reviewRequestOf } from './reviewRunAction';
import type { SyncPill } from './syncPill';
import { ghostButtonStyle } from './ui';

export interface ReviewRunButtonProps {
    labels: KnowledgeGraphLabels;
    review: ReviewRun;
    pill: SyncPill;
    rootId: string | null;
    /** The host's places to review (a review of an unopened root starts on the only one). */
    targets: readonly ReviewTarget[];
    reviewed: boolean;
    changed: number;
    /** The live run record: a review the host runs itself is stopped through the runs port by its id. */
    run: StoredReviewRun | null;
    source: KnowledgeGraphSource;
}

const BUSY = new Set<SyncPill['kind']>(['counting', 'ready', 'running', 'stopping']);

export function ReviewRunButton({ labels, review, pill, rootId, targets, reviewed, changed, run, source }: ReviewRunButtonProps) {
    const trace = useRenderTrace();
    if (!review.available) return null;
    const busy = BUSY.has(pill.kind);
    const action = runActionOf({ labels, busy, reviewed, changed });
    const ownActive = isReviewActive(review.state.status);
    const press = () => {
        if (action.kind !== 'stop') { review.start(reviewRequestOf(rootId, { force: action.force, targets }), { autoConfirm: true }); return; }
        if (ownActive) review.stop();
        else if (run && run.endedAt === undefined && source.runs) void source.runs.stop(run.id).catch((e: unknown) => trace('review stop', `could not stop run ${run.id}`, e instanceof Error ? e : new Error(String(e))));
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
