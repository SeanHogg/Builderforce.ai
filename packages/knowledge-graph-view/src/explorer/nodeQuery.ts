/**
 * The ONE node query over the canonical projection (MEM-14): search, filter (kind / source origin / revision), the
 * bounded visible subset and whether a ref may be inspected. Pure readings of a `KnowledgeGraph` — the list renders
 * `visible`, the graph highlights `refs` (Show in graph), so both read the SAME result and can never disagree.
 *
 * Nothing here walks edges transitively: a query is one pass over the nodes, deduped by ref, so a projection with cycles
 * or a dependency shared by many nodes is read once and can never loop.
 *
 * Access. The projection carries no privacy flag: a node the caller may not read is simply ABSENT from it (the server
 * builds the graph for the caller). So a ref is
 *   - `ok`          a node of the projection that has a source to read;
 *   - `missing`     not in the projection and referenced by nothing, or a `missing` node (a link to a file that does not exist);
 *   - `restricted`  not in the projection, yet an edge of it points at the ref: the node exists and was withheld from this caller.
 * Only `ok` is inspectable.
 */

import { pathOfRef } from '@seanhogg/builderforce-memory/knowledge';
import type { KNode, KnowledgeGraph, NodeRef, Origin } from '@seanhogg/builderforce-memory/knowledge';
import { nodeIndex } from '../graphModel';
import { weakMemo } from '../memo';
import { cmp } from '../order';

export type RevisionFilter = 'all' | 'current' | 'stale';

export interface NodeQuery {
    text: string;
    /** A node kind, or null for every kind. */
    kind: string | null;
    /** Where the knowledge came from (`KNode.origin`), or null for every origin. */
    origin: Origin | null;
    revision: RevisionFilter;
}

export const EMPTY_QUERY: NodeQuery = { text: '', kind: null, origin: null, revision: 'all' };

/** The list rows' page and the visible cap: layout work is done for at most this many nodes at a time. */
export const LIST_PAGE = 200;

export const isEmptyQuery = (q: NodeQuery): boolean => !q.text.trim() && q.kind === null && q.origin === null && q.revision === 'all';

/** What the list row and the inspector both show about one node: one reading, so the two never differ. */
export interface NodeFacts {
    ref: string;
    label: string;
    kind: string;
    origin: Origin;
    /** The root-relative source file (`src:` refs only). */
    path?: string;
    /** 1-based line of the node in its source, when the pack recorded one. */
    line?: number;
    /** The source content hash the node was read or judged from. */
    revision?: string;
    stale: boolean;
}

/** The short form of a revision hash shown in rows and the inspector. */
export const shortRevision = (revision: string): string => revision.replace(/^h:/, '').slice(0, 12);

export function nodeFacts(node: KNode): NodeFacts {
    const path = pathOfRef(node.ref as NodeRef);
    const line = Number(node.badges?.line);
    return {
        ref: node.ref, label: node.label, kind: node.kind, origin: node.origin, stale: !!node.stale,
        ...(path ? { path } : {}),
        ...(Number.isInteger(line) && line > 0 ? { line } : {}),
        ...(node.sourceHash ? { revision: node.sourceHash } : {}),
    };
}

export function matchesQuery(node: KNode, q: NodeQuery): boolean {
    if (q.kind !== null && node.kind !== q.kind) return false;
    if (q.origin !== null && node.origin !== q.origin) return false;
    if (q.revision === 'stale' && !node.stale) return false;
    if (q.revision === 'current' && node.stale) return false;
    const needle = q.text.trim().toLowerCase();
    return !needle || node.label.toLowerCase().includes(needle) || node.ref.toLowerCase().includes(needle);
}

export interface QueryFacets {
    kinds: string[];
    origins: Origin[];
}

export interface Explored {
    /** Every node the query matches, most important first. */
    matches: KNode[];
    /** Their refs: what Show in graph highlights. */
    refs: string[];
    /** The bounded subset the list lays out: at most `limit` nodes, the kept ref included when it matches. */
    visible: KNode[];
    /** Matches beyond `visible` (the "N more" affordance). */
    hidden: number;
    /** Distinct nodes before the query. */
    total: number;
    facets: QueryFacets;
}

/** One pass over the nodes: each ref once (a node listed twice is read once), its facets, and its key when it matches. */
export function exploreNodes(nodes: readonly KNode[], q: NodeQuery, limit: number, keep: string | null = null): Explored {
    const seen = new Set<string>(), kinds = new Set<string>(), origins = new Set<Origin>();
    const keyed: Array<{ node: KNode; ref: string; importance: number }> = [];
    for (const node of nodes) {
        const ref = node.ref;
        if (seen.has(ref)) continue;
        seen.add(ref);
        kinds.add(node.kind);
        origins.add(node.origin);
        if (matchesQuery(node, q)) keyed.push({ node, ref, importance: node.importance });
    }
    // Keys are read once per node, then compared on plain values (`byImportance` order: importance descending, ties by ref).
    keyed.sort((a, b) => b.importance - a.importance || cmp(a.ref, b.ref));
    const matches = keyed.map((k) => k.node);
    const cap = Math.max(1, Math.floor(limit));
    let visible = matches.slice(0, cap);
    if (keep && matches.length > cap && !visible.some((n) => n.ref === keep)) {
        const kept = matches.find((n) => n.ref === keep);
        if (kept) visible = [...visible.slice(0, cap - 1), kept];
    }
    return {
        matches, refs: keyed.map((k) => k.ref), visible, hidden: matches.length - visible.length, total: seen.size,
        facets: { kinds: [...kinds].sort(cmp), origins: [...origins].sort(cmp) },
    };
}

export type NodeAccess = 'ok' | 'missing' | 'restricted';

type Projection = Pick<KnowledgeGraph, 'nodes' | 'edges'>;
const projectedNodes = weakMemo(nodeIndex, graph => graph.nodes);
const missingEnds = new WeakMap<Projection['edges'], { nodes: Projection['nodes']; refs: ReadonlySet<string> }>();

/** Adopt a reading of the exact immutable projection (also used when its worker result arrives). */
export function rememberWithheld(graph: Projection, refs: ReadonlySet<string>): void {
    missingEnds.set(graph.edges, { nodes: graph.nodes, refs });
}

export function withheldRefs(graph: Projection): ReadonlySet<string> {
    const cached = missingEnds.get(graph.edges);
    if (cached?.nodes === graph.nodes) return cached.refs;
    const nodes = projectedNodes(graph);
    const refs = new Set<string>();
    for (const { from, to } of graph.edges) {
        if (!nodes.has(from)) refs.add(from);
        if (!nodes.has(to)) refs.add(to);
    }
    rememberWithheld(graph, refs);
    return refs;
}

export function nodeAccess(graph: Projection, ref: string): NodeAccess {
    const node = projectedNodes(graph).get(ref);
    if (node) return node.kind === 'missing' ? 'missing' : 'ok';
    return withheldRefs(graph).has(ref) ? 'restricted' : 'missing';
}

/** How many distinct endpoints are absent from this projection. */
export const withheldCount = (graph: Projection): number => withheldRefs(graph).size;
