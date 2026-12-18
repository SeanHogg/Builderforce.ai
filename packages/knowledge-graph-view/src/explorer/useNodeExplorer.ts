/**
 * The node list's state over the ONE query (`nodeQuery.ts`): the query, the page limit, the bounded subset and its
 * layout, and the inspect gate. The layout (`byPartition` by default) runs on the VISIBLE subset only — never on every
 * match — so a 2000-node projection lays out one page at a time.
 */

import { useCallback, useMemo, useState } from 'react';
import type { KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { byPartition } from '../graphModel';
import { EMPTY_QUERY, LIST_PAGE, exploreNodes, nodeAccess, withheldCount, type Explored, type NodeAccess, type NodeQuery } from './nodeQuery';

export type NodeLayout<G> = (visible: readonly KNode[]) => G;

export interface NodeExplorerOptions<G> {
    graph: Pick<KnowledgeGraph, 'nodes' | 'edges'>;
    /** The nodes the view draws (the projection's focused set): the graph and the list read the same ones. */
    nodes: readonly KNode[];
    selected: string | null;
    onSelect(ref: string): void;
    /** The page and visible cap (default `LIST_PAGE`). */
    page?: number;
    layout?: NodeLayout<G>;
}

export interface NodeExplorer<G> {
    query: NodeQuery;
    setQuery(patch: Partial<NodeQuery>): void;
    clear(): void;
    explored: Explored;
    /** The layout of `explored.visible`. */
    groups: G;
    showMore(): void;
    /** Linked nodes the projection withholds from this caller. */
    withheld: number;
    /** Opens the inspector for an `ok` ref; any other ref is refused and named in `unavailable`. */
    inspect(ref: string): void;
    /** Why the last refused ref (or the current selection) cannot be inspected; null when nothing is refused. */
    unavailable: Exclude<NodeAccess, 'ok'> | null;
}

export type PartitionGroups = ReturnType<typeof byPartition>;

/** `layout` absent ⇒ the list's partition groups (`byPartition`), so `G` is then `PartitionGroups`. */
export function useNodeExplorer<G = PartitionGroups>({ graph, nodes, selected, onSelect, page = LIST_PAGE, layout }: NodeExplorerOptions<G>): NodeExplorer<G> {
    const [query, setQueryState] = useState<NodeQuery>(EMPTY_QUERY);
    const [limit, setLimit] = useState(page);
    const [refused, setRefused] = useState<{ access: Exclude<NodeAccess, 'ok'>; whileSelected: string | null } | null>(null);
    const setQuery = useCallback((patch: Partial<NodeQuery>) => {
        setQueryState((q) => ({ ...q, ...patch }));
        setLimit(page);
    }, [page]);
    const clear = useCallback(() => { setQueryState(EMPTY_QUERY); setLimit(page); }, [page]);
    const explored = useMemo(() => exploreNodes(nodes, query, limit, selected), [nodes, query, limit, selected]);
    const lay = (layout ?? byPartition) as NodeLayout<G>;
    const groups = useMemo(() => lay(explored.visible), [lay, explored.visible]);
    const showMore = useCallback(() => setLimit((l) => l + page), [page]);
    const inspect = useCallback((ref: string) => {
        const access = nodeAccess(graph, ref);
        if (access === 'ok') {
            setRefused(null);
            onSelect(ref);
        } else {
            setRefused({ access, whileSelected: selected });
        }
    }, [graph, onSelect, selected]);
    const selectedAccess = selected ? nodeAccess(graph, selected) : 'ok';
    // A refusal belongs to the selection it was made under: choosing another node (here or in the graph) clears it.
    const unavailable = (refused && refused.whileSelected === selected ? refused.access : null) ?? (selectedAccess === 'ok' ? null : selectedAccess);
    return { query, setQuery, clear, explored, groups, showMore, withheld: withheldCount(graph), inspect, unavailable };
}
