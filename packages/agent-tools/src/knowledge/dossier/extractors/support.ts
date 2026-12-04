/** What the extractor rows share, so no row copies another's reading of the graph. Pure. */

import { pathOfRef, splitSourceRef, srcRef, type KEdge, type KNode, type KnowledgeGraph, type NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import { DEPLOY_BADGES, DEPLOY_TYPES } from '../../deploy/deployNodes.js';
import type { HistoryCommit } from '../../historyPort.js';
import { VIEW_SPEC_LIMITS, type ViewSpec } from '../../viewSpec.js';
import { FACET_VIEWS } from '../facetViews.js';
import type { DossierInputs, DossierScope } from '../inputs.js';
import type { DossierAnswer, DossierEvidence, DossierFacet } from '../model.js';

export const MAX_TEXT_READS = 10;
export const MAX_LISTED = 8;
export const MAX_EVIDENCE = 8;
const MAX_EXCERPT_CHARS = 200;
/** A value a template shows when there is nothing to name (templates never branch, spec §11). */
export const NONE = '—';

export interface GraphIndex {
    byRef: Map<string, KNode>;
    out: Map<string, KEdge[]>;
    in: Map<string, KEdge[]>;
    files: KNode[];
    pathOf(node: KNode): string;
}

const indexes = new WeakMap<KnowledgeGraph, GraphIndex>();

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
}

/** The graph's lookups, built once per graph. */
export function graphIndexOf(graph: KnowledgeGraph): GraphIndex {
    const held = indexes.get(graph);
    if (held) return held;
    const index: GraphIndex = {
        byRef: new Map(graph.nodes.map((n) => [n.ref, n])),
        out: new Map(),
        in: new Map(),
        files: graph.nodes.filter((n) => n.kind === 'file'),
        // A file ref keeps its whole path (`C#/a.cs`); any other source ref belongs to the file before the `#`.
        pathOf: (node) => (node.kind === 'file' ? splitSourceRef(node.ref, [graph.scope.rootId])?.path : pathOfRef(node.ref)) ?? '',
    };
    for (const edge of graph.edges) {
        push(index.out, edge.from, edge);
        push(index.in, edge.to, edge);
    }
    indexes.set(graph, index);
    return index;
}

export const fileRef = (graph: KnowledgeGraph, path: string): NodeRef => srcRef(graph.scope.rootId, path);

/** The refs on the other end of every edge of `ref`. */
export function endsOf(index: GraphIndex, ref: string): NodeRef[] {
    return [...(index.out.get(ref) ?? []).map((e) => e.to), ...(index.in.get(ref) ?? []).map((e) => e.from)];
}

/** The scope's file nodes, most important first. */
export function scopeFiles(scope: DossierScope, graph: KnowledgeGraph): KNode[] {
    const index = graphIndexOf(graph);
    return scope.paths.map((p) => index.byRef.get(fileRef(graph, p)))
        .filter((n): n is KNode => n !== undefined)
        .sort((a, b) => b.importance - a.importance || a.ref.localeCompare(b.ref));
}

/** The symbol nodes the scope's files contain (a symbol scope is itself). */
export function scopeSymbols(scope: DossierScope, graph: KnowledgeGraph): KNode[] {
    if (scope.node.kind === 'symbol') return [scope.node];
    const index = graphIndexOf(graph);
    return scopeFiles(scope, graph).flatMap((f) => (index.out.get(f.ref) ?? [])
        .filter((e) => e.kind === 'contains')
        .map((e) => index.byRef.get(e.to))
        .filter((n): n is KNode => n?.kind === 'symbol'));
}

/** Every ref that stands for the scope: itself, its files and the symbols they contain (a symbol scope: only itself). */
export function scopeRefs(scope: DossierScope, graph: KnowledgeGraph): Set<string> {
    if (scope.node.kind === 'symbol') return new Set<string>([scope.ref]);
    return new Set<string>([scope.ref, ...scope.paths.map((p) => fileRef(graph, p)), ...scopeSymbols(scope, graph).map((n) => n.ref)]);
}

export function topJoined(list: readonly string[], max: number = MAX_LISTED): string {
    return list.slice(0, max).join(', ');
}

/** `YYYY-MM-DD`. */
export function isoDay(at: string | number): string {
    const date = new Date(at);
    return Number.isNaN(date.getTime()) ? String(at) : date.toISOString().slice(0, 10);
}

export interface AnswerDraft {
    facet: DossierFacet;
    id: string;
    params: Record<string, string | number>;
    evidence: readonly DossierEvidence[];
    basis?: DossierAnswer['basis'];
    weight: number;
    view?: ViewSpec;
}

/** No answer without evidence: an empty list is no answer. */
export function answer(draft: AnswerDraft): DossierAnswer[] {
    if (draft.evidence.length === 0) return [];
    const evidence = draft.evidence.slice(0, MAX_EVIDENCE)
        .map((e) => (e.excerpt ? { ...e, excerpt: e.excerpt.slice(0, MAX_EXCERPT_CHARS) } : e));
    return [{
        facet: draft.facet, id: draft.id, params: draft.params, evidence, basis: draft.basis ?? 'derived', weight: draft.weight,
        ...(draft.view ? { view: draft.view } : {}),
    }];
}

export function commitEvidence(commit: HistoryCommit): DossierEvidence {
    return { source: 'git', ref: commit.sha ?? commit.at, at: commit.at, ...(commit.subject ? { excerpt: commit.subject } : {}) };
}

/** The distinct items of a list badge over the scope's files, each with the files that carry it (most important first). */
export function badgeItems(scope: DossierScope, graph: KnowledgeGraph, badge: string, separator: string): Map<string, string[]> {
    const index = graphIndexOf(graph);
    const out = new Map<string, string[]>();
    for (const file of scopeFiles(scope, graph)) {
        const value = file.badges?.[badge];
        if (typeof value !== 'string') continue;
        for (const item of value.split(separator).map((s) => s.trim()).filter(Boolean)) push(out, item, index.pathOf(file));
    }
    return out;
}

export function itemEvidence(source: DossierEvidence['source'], items: Map<string, string[]>): DossierEvidence[] {
    return [...items].map(([item, paths]) => ({ source, ref: paths[0]!, excerpt: item }));
}

/** The value the scope's files state most often (ties by name), with the files that state it. */
export function majority(scope: DossierScope, graph: KnowledgeGraph, valueOf: (file: KNode) => string | undefined): { value: string; files: KNode[] } | undefined {
    const groups = new Map<string, KNode[]>();
    for (const file of scopeFiles(scope, graph)) {
        const value = valueOf(file);
        if (value) push(groups, value, file);
    }
    const top = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0];
    return top ? { value: top[0], files: top[1] } : undefined;
}

export function pathEvidence(source: DossierEvidence['source'], files: readonly KNode[], graph: KnowledgeGraph): DossierEvidence[] {
    const index = graphIndexOf(graph);
    return files.map((f) => ({ source, ref: index.pathOf(f) }));
}

/** The deployable units that build from, or contain, a file of the scope. */
export function deployUnitsFor(scope: DossierScope, graph: KnowledgeGraph): KNode[] {
    const index = graphIndexOf(graph);
    const refs = scopeRefs(scope, graph);
    const covers = (source: string): boolean => source === '.' || scope.paths.some((p) => p === source || p.startsWith(`${source}/`));
    return graph.nodes.filter((n) => n.badges?.[DEPLOY_BADGES.type] === DEPLOY_TYPES.unit
        && ((index.out.get(n.ref) ?? []).some((e) => e.kind === 'contains' && refs.has(e.to))
            || String(n.badges[DEPLOY_BADGES.source] ?? '').split(',').filter(Boolean).some(covers)));
}

/** The edge kinds that say one thing relies on another: what `how.calls`, `how.calledBy` and the flow walk. */
export const RELIANCE_KINDS: ReadonlySet<string> = new Set(['calls', 'uses', 'references']);

/** The nodes on the other end of the scope's reliance edges, heaviest first. */
export function reliance(scope: DossierScope, graph: KnowledgeGraph, direction: 'out' | 'in'): Array<{ node: KNode; weight: number }> {
    const index = graphIndexOf(graph);
    const refs = scopeRefs(scope, graph);
    const found = new Map<string, { node: KNode; weight: number }>();
    for (const ref of refs) {
        for (const edge of index[direction].get(ref) ?? []) {
            const other = direction === 'out' ? edge.to : edge.from;
            const node = RELIANCE_KINDS.has(edge.kind) && !refs.has(other) ? index.byRef.get(other) : undefined;
            if (node && (found.get(other)?.weight ?? -1) < edge.weight) found.set(other, { node, weight: edge.weight });
        }
    }
    return [...found.values()].sort((a, b) => b.weight - a.weight || a.node.ref.localeCompare(b.node.ref));
}

/** The `how.calls` / `how.calledBy` rows: the same reading, one per direction. */
export function relianceAnswer(scope: DossierScope, inputs: DossierInputs, direction: 'out' | 'in', id: string, weight: number): DossierAnswer[] {
    const others = reliance(scope, inputs.graph, direction);
    const index = graphIndexOf(inputs.graph);
    return answer({
        facet: 'how', id, weight,
        params: { names: topJoined(others.map((o) => o.node.label)), count: others.length },
        evidence: others.map((o) => ({ source: 'call-graph', ref: index.pathOf(o.node) || o.node.ref, excerpt: o.node.label })),
        view: { ...FACET_VIEWS.what(scope), highlight: others.slice(0, VIEW_SPEC_LIMITS.refs).map((o) => o.node.ref) },
    });
}

const DOCS_PACK = 'docs';
const DOC_LINK_KINDS: ReadonlySet<string> = new Set(['mentions', 'links', 'references']);

/** The documents (root-relative paths) that mention or link the scope. */
export function docsLinking(scope: DossierScope, graph: KnowledgeGraph): string[] {
    const index = graphIndexOf(graph);
    const docs = new Set<string>();
    for (const ref of scopeRefs(scope, graph)) {
        for (const edge of index.in.get(ref) ?? []) {
            const from = DOC_LINK_KINDS.has(edge.kind) ? index.byRef.get(edge.from) : undefined;
            const path = from?.pack === DOCS_PACK ? index.pathOf(from) : '';
            if (path && !scope.paths.includes(path)) docs.add(path);
        }
    }
    return [...docs].sort();
}
