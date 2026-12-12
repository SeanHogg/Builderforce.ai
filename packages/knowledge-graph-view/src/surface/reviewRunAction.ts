/**
 * The Run button's reading (design prototype `#runBtn`), pure: what pressing it does for the situation. Never reviewed ⇒ "Review this project" (primary); files changed
 * since the last review ⇒ "Update review" (primary, reads only those files); otherwise "Review again" (reads every file, `force`); while a review runs ⇒ "Stop".
 * The same request builder serves the chip (never reviewed), the button and the welcome card, so one press means one thing everywhere.
 */

import type { KnowledgeGraphLabels } from '../labels';
import type { ReviewRequest, ReviewTarget } from '../types';

export type RunActionKind = 'first' | 'update' | 'again' | 'stop';

export interface RunAction {
    kind: RunActionKind;
    label: string;
    title: string;
    /** The accent style: the next review is the thing to do. */
    primary: boolean;
    /** Reads every file (ignores what the last review stored). */
    force: boolean;
}

export interface RunActionInput {
    labels: KnowledgeGraphLabels;
    /** A review is counting, waiting, running or stopping. */
    busy: boolean;
    /** The root has a finished review. */
    reviewed: boolean;
    /** Files changed since it. */
    changed: number;
}

export function runActionOf({ labels, busy, reviewed, changed }: RunActionInput): RunAction {
    const r = labels.surface.run.review;
    if (busy) return { kind: 'stop', label: r.runStop, title: r.runStopTip, primary: false, force: false };
    if (!reviewed) return { kind: 'first', label: r.runFirst, title: r.runFirstTip, primary: true, force: false };
    if (changed > 0) return { kind: 'update', label: r.runUpdate, title: r.runUpdateTip, primary: true, force: false };
    return { kind: 'again', label: r.runAgain, title: r.runAgainTip, primary: false, force: true };
}

/**
 * The ONE builder of the review a press starts (the chip, the Run button, the Answer's update link and the welcome card all use it): of the open root; with none
 * open, of the host's ONE place to review when it offers exactly one (targets), else its picker. Reads everything only when asked; history is sent only when a
 * choice was made (the host's default reads the 90-day history).
 */
export function reviewRequestOf(rootId: string | null | undefined, opts: { force?: boolean; history?: boolean; targets?: readonly Pick<ReviewTarget, 'id'>[] } = {}): ReviewRequest {
    const only = opts.targets?.length === 1 ? opts.targets[0]!.id : undefined;
    return {
        ...(rootId ? { rootId } : only ? { target: only } : { pick: true }),
        ...(opts.force ? { force: true } : {}),
        ...(opts.history !== undefined ? { history: opts.history } : {}),
    };
}

type ReviewStarter = { available: boolean; start(req: ReviewRequest, opts?: { autoConfirm?: boolean }): void };

/** Starts the review the person already chose (the plan is answered yes as it lands): of the open root, else the host's one place to review, else its picker. */
export function startReviewOf(review: ReviewStarter, rootId: string | null | undefined, targets: readonly Pick<ReviewTarget, 'id'>[]): void {
    review.start(reviewRequestOf(rootId, { targets }), { autoConfirm: true });
}

/** The update the Answer's as-of line and the Changes sheet start; undefined when the host cannot review or no root is open. */
export function updateReviewOf(review: ReviewStarter, rootId: string | null | undefined, targets: readonly Pick<ReviewTarget, 'id'>[]): (() => void) | undefined {
    return review.available && rootId ? () => startReviewOf(review, rootId, targets) : undefined;
}
