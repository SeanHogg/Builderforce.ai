/**
 * The first-run welcome card's wiring: when it shows (`firstReviewShown`), what its buttons start (the same review request the Run button builds, plan answered yes)
 * and what it reads (the project's name, the files the plan counted, the progress of the run). It is an overlay over the stage and the Answer column
 * (`ViewColumns`), and only with ONE place to review: a host that offers several keeps its launcher.
 */

import { useState } from 'react';
import type { KnowledgeGraphLabels } from '../labels';
import type { KnowledgeGraphSource, ReviewRunSummary, ReviewTarget, StoredReviewRun, SyncStatus } from '../types';
import type { KnowledgeGraphState } from '../useKnowledgeGraph';
import { FirstReviewCard } from './FirstReviewCard';
import { firstReviewShown, phaseAt } from './firstReviewModel';
import { reviewRequestOf } from './reviewRunAction';
import { finishedRuns } from './run/reviewCardsModel';
import { useReviewSchedule } from './run/useReviewSchedule';
import { syncPill } from './syncPill';

export interface FirstReviewProps {
    kg: KnowledgeGraphState;
    source: KnowledgeGraphSource;
    labels: KnowledgeGraphLabels;
    targets: readonly ReviewTarget[];
    hasGraph: boolean;
    lastReviewedAt: string | undefined;
    sync: SyncStatus | null;
    /** The live run record. */
    run: StoredReviewRun | null;
    /** The root's earlier runs (newest first), when read. */
    history: readonly ReviewRunSummary[];
    narrow: boolean;
}

export function FirstReview({ kg, source, labels, targets, hasGraph, lastReviewedAt, sync, run, history, narrow }: FirstReviewProps) {
    const [dismissed, setDismissed] = useState(false);
    const schedule = useReviewSchedule(source.runs, kg.rootId);
    const state = kg.review.state;
    const shown = targets.length <= 1 && firstReviewShown({ available: kg.review.available, hasGraph, loadStatus: kg.status, lastReviewedAt, review: state.status, dismissed });
    if (!shown) return null;
    const running = state.status !== 'idle' && state.status !== 'cancelled' && state.status !== 'done' && state.status !== 'aborted' && state.status !== 'error';
    const pill = syncPill({ labels, review: state, stale: false, refreshFailed: false, sync, run });
    const name = kg.scopes.find((s) => s.rootId === kg.rootId)?.title ?? targets[0]?.title ?? kg.rootId ?? '';
    const planned = state.status === 'confirm' ? state.plan.files : undefined;
    const files = planned ?? (sync && sync.local.files > 0 ? sync.local.files : undefined);
    const phase = state.status === 'running' || state.status === 'planning' || state.status === 'stopping' ? state.progress?.phase : run?.phases[run.phases.length - 1]?.phase;
    return (
        <FirstReviewCard
            labels={labels} name={name} files={files} running={running} frac={pill.frac} phase={phaseAt(phase)} narrow={narrow} schedule={schedule}
            hasEarlier={finishedRuns(history).length > 0 || run?.outcome === 'done'}
            onStart={(withHistory) => kg.review.start(reviewRequestOf(kg.rootId, { history: withHistory, ...(targets[0] ? { target: targets[0].id } : {}) }), { autoConfirm: true })}
            onStop={kg.review.stop} onOpenLast={() => setDismissed(true)}
        />
    );
}
