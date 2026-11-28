/**
 * The Run button's reading (design prototype `#runBtn`), pure: what pressing it does for the situation. Never reviewed ⇒ "Review this project" (primary); files changed
 * since the last review ⇒ "Update review" (primary, reads only those files); otherwise "Review again" (reads every file, `force`); while a review runs ⇒ "Stop".
 * The same request builder serves the chip (never reviewed), the button and the welcome card, so one press means one thing everywhere.
 */

import type { KnowledgeGraphLabels } from '../labels';
import type { ReviewRequest } from '../types';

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

/** The review a press starts: of the open root (or the host's one place to review, or its picker, when there is none), reading everything only when asked; `history` is sent only when a choice was made (the host's default reads the 90-day history). */
export function reviewRequestOf(rootId: string | null | undefined, opts: { force?: boolean; history?: boolean; target?: string } = {}): ReviewRequest {
    return {
        ...(rootId ? { rootId } : opts.target ? { target: opts.target } : { pick: true }),
        ...(opts.force ? { force: true } : {}),
        ...(opts.history !== undefined ? { history: opts.history } : {}),
    };
}
