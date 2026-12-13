/** The shape of the view's state (`useKnowledgeGraph`): what a reader of the graph, its status and the scopes list sees. */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { LensDef } from './lenses';
import type { ReviewRun } from './useReviewRun';
import type { KnowledgeBaseline, KnowledgeScopeSummary, KnowledgeSearchHit, LensId, NotReviewedHere } from './types';

/**
 * `not-here`: the host holds no review of the root on THIS machine (PRD 41 A7) — Review, or the server's copy.
 * `idle`: a run-gated host (`source.runGated`) has a reviewed root but nothing drawn, and builds nothing until Run.
 */
export type GraphStatus = 'loading' | 'empty' | 'load-failed' | 'ready' | 'error' | 'not-here' | 'idle';

/** Where the scopes list came from: `seen` = the last-seen list a first paint borrows, `fresh` = the host's answer, `failed` = the host's read failed (the list, if any, is the seen one). */
export type ScopesState = 'seen' | 'fresh' | 'failed';

export interface KnowledgeGraphState {
    status: GraphStatus;
    /** The root `status` was reached for; null when it is about no root (the scopes loading, none listed, the scopes failed). */
    statusRootId: string | null;
    /** Whether `scopes` is the host's fresh answer, the last-seen list, or the host's read failed. */
    scopesState: ScopesState;
    /** Set while `status` is `not-here`: whether the host can also seed from the server's copy. */
    notHere: NotReviewedHere['notReviewedHere'] | null;
    scopes: KnowledgeScopeSummary[];
    rootId: string | null;
    graph: KnowledgeGraph | null;
    /** The root's stored "before" (Compare), from the host; null when it keeps none. */
    baseline: KnowledgeBaseline | null;
    lens: LensDef;
    /** The lens the person asked for (or the host opened on); differs from `lens` when it does not apply. */
    requested: LensDef;
    lenses: LensDef[];
    selected: string | null;
    focus: string[];
    query: string;
    hits: KnowledgeSearchHit[] | null;
    review: ReviewRun;
    /** The graph on screen is the last one seen (or a reload is in flight): a fresh read has not landed yet. */
    stale: boolean;
    /** The fresh read failed while a graph was drawn; that graph stays and the view offers Retry. */
    refreshFailed: boolean;
    /** The open root is loaded and tracked live. Always true on a host that is not run-gated. */
    running: boolean;
    /** Run: load the open root once and track its changes from then on (a run-gated host builds nothing before it). */
    run(): void;
    selectRoot(rootId: string): void;
    setLens(id: LensId): void;
    select(ref: string | null): void;
    setFocus(refs: string[]): void;
    /** Focus the refs and, when some are not in the loaded graph, load around them (search and Show both use this). */
    focusRefs(refs: string[]): void;
    search(q: string): Promise<void>;
    reload(): void;
    /** Moves when the host reports a data source of the open root changed (a trace was written): readers of the Sync status re-read. */
    sourcesTick: number;
}
