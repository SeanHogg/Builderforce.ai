/**
 * knowledge/analysisRetention.ts — THE policy of how long a finished analysis is worth keeping, shared by every cache of analyses:
 * the in-thread per-sha cache (`workspaceAnalysis.ts`), the host's shared cache in front of the L3 worker, and (through
 * {@link isTransientToolFailure}) the on-disk verdicts of a tool that failed (`codeAnalysisTool.ts`).
 *
 * The cache key already names the tree (its sha plus the scope), so an entry is right until the tree changes. A partly failed
 * analysis is no exception when the failure is the tree's own (an unresolvable import, a tool that cannot parse a file):
 * running it again on the same tree only repeats it, for minutes. A failure that is the moment's (a timeout, a cancelled run,
 * the network) is retried soon. A deterministic verdict is still not held for ever — an environment fix (an installed tool)
 * should be picked up without a tree change — so it is bounded by a long lifetime; an explicit "analyse again" always re-runs.
 */

import type { CodeAnalysisSnapshot } from '../codeAnalysis.js';

/** How long a verdict with a TRANSIENT failure (a timeout, a cancelled run, the network) is kept before the tree is analysed again. */
export const FAILED_RETAIN_MS = 2 * 60_000;
/** How long a verdict whose failures are the tree's own is kept: long, since the same tree gives the same failure. */
export const DETERMINISTIC_RETAIN_MS = 6 * 60 * 60_000;
/** How long an analysis of a tree git cannot identify is kept (it may change unseen). */
export const UNIDENTIFIED_RETAIN_MS = 20_000;

/** Failure text that names the moment, not the tree: a timeout, an abort or cancellation, a dropped connection. */
const TRANSIENT_FAILURE = /time[ds]?[ -]?out|timeout|ETIMEDOUT|abort|cancel|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|fetch failed|network|EBUSY|EMFILE|ENOMEM|killed/i;

/** Whether a tool's failure is the moment's (retry soon) rather than the tree's. Only a `failed` tool can be transient: a tool that completed or was not measured is never retried for that. */
export function isTransientToolFailure(tool: { status: string; error?: string }): boolean {
    return tool.status === 'failed' && TRANSIENT_FAILURE.test(tool.error ?? '');
}

export interface AnalysisKeepOptions {
    /** False when git cannot name the tree: whatever the verdict, it is held only {@link UNIDENTIFIED_RETAIN_MS}. Default true. */
    identified?: boolean;
}

/**
 * Whether (and how long) a finished analysis is worth keeping: `false` with no snapshot; `true` (for its key, until the tree
 * changes) when every analyzer completed; a number of milliseconds otherwise — short when a failure is transient, long when the
 * failures are the tree's own, and never longer than {@link UNIDENTIFIED_RETAIN_MS} for a tree git cannot identify.
 */
export function analysisKeep(snapshot: CodeAnalysisSnapshot | null, opts: AnalysisKeepOptions = {}): boolean | number {
    if (!snapshot) return false;
    const healthy = snapshot.tools.every((t) => t.status === 'complete');
    const verdict = healthy ? undefined : snapshot.tools.some((t) => isTransientToolFailure(t as { status: string; error?: string })) ? FAILED_RETAIN_MS : DETERMINISTIC_RETAIN_MS;
    const bounds = [verdict, opts.identified === false ? UNIDENTIFIED_RETAIN_MS : undefined].filter((n): n is number => n !== undefined);
    return bounds.length > 0 ? Math.min(...bounds) : true;
}
