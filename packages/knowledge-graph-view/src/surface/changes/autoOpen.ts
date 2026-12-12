/**
 * When the agent's first write opens the Changes sheet on its own. One rule, pure, so it is read without a DOM:
 *
 *  - only a RISE of the host's write count counts (a read-only tool call, a re-push of the same set and a remount that finds writes already there never open it);
 *  - only when the Answer column is on its default, the Act tab (no panel is open). A sheet the person opened is theirs: later writes keep counting into the
 *    sheet's rows but never take the column from them (the old view switch's "the toggle outranks the run");
 *  - never while a knowledge review runs: a review is minutes of work the person started on purpose and a write must not pull the column off it.
 */

export interface AutoOpenInput {
    /** The write count last seen. */
    previousWrites: number;
    /** The write count now. */
    writes: number;
    /** The open panel id; null is the Act tab (the default). */
    panel: string | null;
    /** A knowledge review is planning, confirming or running. */
    reviewActive: boolean;
}

export function shouldAutoOpenChanges({ previousWrites, writes, panel, reviewActive }: AutoOpenInput): boolean {
    return writes > previousWrites && panel === null && !reviewActive;
}
