/** What the Review tab's cards read off the records, pure: what a run was, how many files it read. */

import type { KnowledgeGraphLabels } from '../../labels';
import type { ReviewRunSummary } from '../../types';
import { extractProgress } from './runPace';

export type RunWhat = 'first' | 'full' | 'update' | 'server';

/**
 * What a run was. `runs` is the root's history, newest first: a plain review with nothing earlier is the first review, a later one an update;
 * a forced one is a full review and a server-copy seed says so.
 */
export function whatOf(run: Pick<ReviewRunSummary, 'id' | 'kind'>, runs: readonly Pick<ReviewRunSummary, 'id' | 'outcome'>[]): RunWhat {
    if (run.kind === 'seed') return 'server';
    if (run.kind === 're-review') return 'full';
    // The first review is the oldest one that FINISHED (an earlier run that failed or stopped does not make a later one an update).
    const done = finishedRuns(runs);
    return done.length > 0 && done[done.length - 1]!.id === run.id ? 'first' : 'update';
}

/** A run's kind, in the reader's words. */
export function whatText(labels: KnowledgeGraphLabels, what: RunWhat): string {
    const w = labels.surface.run.reviewCards;
    return { first: w.whatFirst, full: w.whatFull, update: w.whatUpdate, server: w.whatServer }[what];
}

/** The files a run read: its report's count, else how far its read phase got. */
export const filesReadOf = (run: Pick<ReviewRunSummary, 'phases' | 'startedAt' | 'endedAt' | 'updatedAt' | 'report'>): number =>
    run.report?.extracted ?? extractProgress(run)?.done ?? 0;

/** The runs that finished (a run still going, or one that stopped or failed, is not "the last review"). */
export const finishedRuns = <T extends Pick<ReviewRunSummary, 'outcome'>>(runs: readonly T[]): T[] => runs.filter((r) => r.outcome === 'done');
