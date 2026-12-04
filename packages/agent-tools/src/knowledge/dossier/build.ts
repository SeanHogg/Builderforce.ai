/** Resolving a scope and building its dossier (docs/specs/code-dossier.md §1). Pure over {@link DossierInputs}. */

import { splitSourceRef, srcRef, type KNode, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { CODE_PACK_ID } from '../codeNodes.js';
import { DOSSIER_EXTRACTORS } from './extractors/index.js';
import { endsOf, graphIndexOf, isoDay, type GraphIndex } from './extractors/support.js';
import { FACET_VIEWS } from './facetViews.js';
import type { DossierExtractor, DossierInputs, DossierScope } from './inputs.js';
import { DOSSIER_FACETS, type CodeDossier, type DossierAnswer, type DossierFacet, type DossierGap, type DossierGapReason } from './model.js';

export const MAX_SCOPE_QUERY_CHARS = 512;

/** A node the graph does not hold, standing for the whole root or a folder of it. */
const synthetic = (ref: string, kind: string, label: string): KNode =>
    ({ ref: ref as KNode['ref'], kind, label, pack: CODE_PACK_ID, importance: 0, origin: 'extracted' });

/** The files a node covers. */
function pathsOfNode(index: GraphIndex, node: KNode): string[] {
    if (node.kind === 'file') return [index.pathOf(node)];
    if (node.kind === 'area') {
        const under = `${index.pathOf(node)}/`;
        return index.files.filter((f) => f.area === node.ref || index.pathOf(f).startsWith(under)).map(index.pathOf);
    }
    if (node.ref.startsWith('src:')) return [index.pathOf(node)];
    // An entity covers the files linked with it.
    return [...new Set(endsOf(index, node.ref).flatMap((end) => {
        const other = index.byRef.get(end);
        return other?.kind === 'file' ? [index.pathOf(other)] : [];
    }))];
}

const scopeOf = (index: GraphIndex, node: KNode): DossierScope => ({ ref: node.ref, node, paths: pathsOfNode(index, node) });

function folderScope(index: GraphIndex, rootId: string, path: string): DossierScope | undefined {
    const folder = path.replace(/\/+$/, '');
    if (!folder) return undefined;
    const area = srcRef(rootId, folder);
    const paths = index.files.filter((f) => f.area === area || index.pathOf(f).startsWith(`${folder}/`)).map(index.pathOf);
    return paths.length > 0 ? { ref: area, node: synthetic(area, 'area', folder), paths } : undefined;
}

/** A NodeRef, the root id, a root-relative path, a unique path suffix or a unique symbol name; anything ambiguous is nothing. */
export function resolveDossierScope(graph: KnowledgeGraph, query: string): DossierScope | undefined {
    const q = query.trim();
    if (!q || q.length > MAX_SCOPE_QUERY_CHARS) return undefined;
    const index = graphIndexOf(graph);
    const { rootId } = graph.scope;
    const byRef = index.byRef.get(q);
    if (byRef) return scopeOf(index, byRef);
    if (q === rootId) return { ref: rootId, node: synthetic(rootId, 'system', rootId), paths: index.files.map(index.pathOf) };
    const path = splitSourceRef(q, [rootId])?.path ?? q.replace(/\\/g, '/').replace(/^\.\//, '');
    const exact = index.byRef.get(srcRef(rootId, path));
    if (exact) return scopeOf(index, exact);
    const folder = folderScope(index, rootId, path);
    if (folder) return folder;
    const bySuffix = index.files.filter((f) => index.pathOf(f).endsWith(`/${path}`));
    if (bySuffix.length > 0) return bySuffix.length === 1 ? scopeOf(index, bySuffix[0]!) : undefined;
    const symbols = graph.nodes.filter((n) => n.kind === 'symbol' && n.label === q);
    return symbols.length === 1 ? scopeOf(index, symbols[0]!) : undefined;
}

export interface BuildDossierOptions {
    facets?: readonly DossierFacet[];
    extractors?: readonly DossierExtractor[];
    /** Told of a row that threw (its facet is then `not-found`). Without it the failure rejects the build. */
    onError?: (error: unknown) => void;
}

/** Rows share one read per file. */
function sharedReads(inputs: DossierInputs): DossierInputs {
    const { readText } = inputs;
    if (!readText) return inputs;
    const reads = new Map<string, Promise<string | undefined>>();
    return {
        ...inputs,
        readText: (path) => {
            let read = reads.get(path);
            if (!read) reads.set(path, (read = readText(path)));
            return read;
        },
    };
}

const unmetNeed = (row: DossierExtractor, inputs: DossierInputs): DossierGapReason | undefined =>
    row.needs.includes('history') && !inputs.history ? 'no-history' : row.needs.includes('text') && !inputs.readText ? 'no-text' : undefined;

interface RowResult { facet: DossierFacet; answers: DossierAnswer[]; missing?: DossierGapReason }

async function runRow(row: DossierExtractor, scope: DossierScope, inputs: DossierInputs, onError: BuildDossierOptions['onError']): Promise<RowResult> {
    const unmet = unmetNeed(row, inputs);
    if (unmet) return { facet: row.facet, answers: [], missing: unmet };
    try {
        return { facet: row.facet, answers: await row.extract(scope, inputs) };
    } catch (error) {
        if (!onError) throw error;
        onError(error);
        return { facet: row.facet, answers: [], missing: 'not-found' };
    }
}

function basisOf({ graph, history }: DossierInputs): CodeDossier['basis'] {
    const times = (history ?? []).map((c) => Date.parse(c.at)).filter(Number.isFinite);
    const headSha = history?.[0]?.sha;
    return {
        graphVersion: graph.scope.digest,
        ...(headSha ? { headSha } : {}),
        historyCommits: history?.length ?? 0,
        ...(times.length > 0 ? { historySince: isoDay(times.reduce((a, b) => Math.min(a, b))) } : {}),
    };
}

export async function buildDossier(scope: DossierScope, inputs: DossierInputs, opts: BuildDossierOptions = {}): Promise<CodeDossier> {
    const wanted = DOSSIER_FACETS.filter((f) => !opts.facets?.length || opts.facets.includes(f));
    const shared = sharedReads(inputs);
    const rows = await Promise.all((opts.extractors ?? DOSSIER_EXTRACTORS)
        .filter((row) => wanted.includes(row.facet))
        .map((row) => runRow(row, scope, shared, opts.onError)));
    const answers = rows.flatMap((r) => r.answers)
        .sort((a, b) => DOSSIER_FACETS.indexOf(a.facet) - DOSSIER_FACETS.indexOf(b.facet) || b.weight - a.weight)
        .map((a) => ({ ...a, view: a.view ?? FACET_VIEWS[a.facet](scope) }));
    const gaps: DossierGap[] = wanted
        .filter((facet) => !answers.some((a) => a.facet === facet))
        .map((facet) => ({ facet, reason: rows.find((r) => r.facet === facet && r.missing)?.missing ?? 'not-found' }));
    return { version: 1, rootId: inputs.graph.scope.rootId, scope: scope.ref, label: scope.node.label, answers, gaps, basis: basisOf(inputs) };
}
