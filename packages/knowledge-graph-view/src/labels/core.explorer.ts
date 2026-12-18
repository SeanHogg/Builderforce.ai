/** The node list's search, filters and inspector provenance words (MEM-14): part of `CoreLabels` (`core.ts`). */

export interface ExplorerLabels {
    /** The node list's own name and its keyboard hint. */
    explorerListLabel: string;
    explorerListHint: string;
    /** The filter box over the node list. */
    explorerSearchLabel: string;
    explorerSearchPlaceholder: string;
    /** The "every value" option of the Kind and Origin filters. */
    explorerAnyOption: string;
    explorerRevisionLabel: string;
    explorerRevisionCurrent: string;
    explorerRevisionStale: string;
    /** `{shown}` rows of `{total}` matching nodes. */
    explorerMatches: string;
    explorerShowInGraph: string;
    explorerClear: string;
    /** `{count}` more matches beyond the drawn page. */
    explorerShowMore: string;
    explorerNoMatches: string;
    /** `{count}` nodes the graph links to that this person may not read. */
    explorerWithheld: string;
    explorerUnavailableMissing: string;
    explorerUnavailableRestricted: string;
    /** The inspector's Source and Revision rows. */
    explorerSourceLabel: string;
    explorerOpenSource: string;
    explorerNoSource: string;
    explorerRevisionNone: string;
}

export const EXPLORER_DEFAULTS: ExplorerLabels = {
    explorerListLabel: 'Nodes',
    explorerListHint: 'Use the arrow keys to move between nodes and Enter to inspect one.',
    explorerSearchLabel: 'Filter nodes',
    explorerSearchPlaceholder: 'Filter by name or path',
    explorerAnyOption: 'All',
    explorerRevisionLabel: 'Revision',
    explorerRevisionCurrent: 'Current',
    explorerRevisionStale: 'Stale',
    explorerMatches: '{shown} of {total} nodes',
    explorerShowInGraph: 'Show in graph',
    explorerClear: 'Clear filters',
    explorerShowMore: 'Show {count} more',
    explorerNoMatches: 'No nodes match these filters.',
    explorerWithheld: '{count} linked nodes are not available to you.',
    explorerUnavailableMissing: 'This node is not in the graph, so it cannot be inspected.',
    explorerUnavailableRestricted: 'You do not have access to this node.',
    explorerSourceLabel: 'Source',
    explorerOpenSource: 'Open source',
    explorerNoSource: 'No source file',
    explorerRevisionNone: 'Not recorded',
};
