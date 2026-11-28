/**
 * When the first-run welcome card shows (design prototype `#first`), pure. It is for a project that has NEVER been reviewed: nothing is drawn yet (the empty or
 * "not here" state) and the host has no review time for it, or the first review is running. It never covers a project that already has a review: any review time,
 * or any graph on screen, hides it. A person may put it away only when an earlier review exists to open (`hasEarlier`).
 */

import type { ReviewPhase } from '@seanhogg/builderforce-memory/knowledge';
import type { ReviewState } from '../useReviewRun';

export interface FirstReviewInput {
    /** The host can review at all. */
    available: boolean;
    /** A graph is on screen. */
    hasGraph: boolean;
    /** The view's load status (`useKnowledgeGraph`). */
    loadStatus: string;
    /** When the root was last reviewed (ISO), if the host knows. */
    lastReviewedAt: string | undefined;
    review: ReviewState['status'];
    /** The person closed the card (only offered with an earlier review). */
    dismissed: boolean;
}

const RUNNING = new Set<ReviewState['status']>(['planning', 'confirm', 'running', 'stopping']);

export function firstReviewShown({ available, hasGraph, loadStatus, lastReviewedAt, review, dismissed }: FirstReviewInput): boolean {
    if (!available || lastReviewedAt) return false;
    if (RUNNING.has(review)) return !hasGraph;
    if (dismissed || hasGraph) return false;
    return loadStatus === 'empty' || loadStatus === 'not-here';
}

/** The phases the card lists, in the order a review takes them. */
export const FIRST_PHASES = ['plan', 'extract', 'analyse', 'judge', 'write'] as const;
const ORDER: readonly ReviewPhase[] = ['plan', 'extract', 'resolve', 'mapped', 'analyse', 'judge', 'compare', 'write', 'index', 'done'];

/** The index in {@link FIRST_PHASES} of the phase in hand (the last listed one reached); -1 before any is reported. */
export function phaseAt(current: ReviewPhase | undefined): number {
    if (!current) return -1;
    const at = ORDER.indexOf(current);
    let found = -1;
    FIRST_PHASES.forEach((p, i) => { if (ORDER.indexOf(p) <= at) found = i; });
    return found;
}
