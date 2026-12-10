/**
 * The graph view as plain text for a bug or improvement report — what *Copy diagnostics* puts
 * on the clipboard. PURE (the caller supplies the time) and English on purpose, like
 * `reviewDiagnostics.ts`: it is read by whoever triages the report, not by the person who
 * copied it. Counts are `k=v` pairs sorted by key, so equal input gives equal text.
 */

import { diagnosticsReport } from '@builderforce/diagnostics-report';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { cmp } from './order';
import { reviewDiagnosticsText } from './reviewDiagnostics';
import type { ReviewState } from './useReviewRun';
import { surfaceDiagnosticSections, type SurfaceDiagnosticsInput } from './surfaceDiagnostics';
import type { DiagnosticSection, Diagnostics } from './diagnosticSection';
import type { LensId, StoredReviewRun, ViewMode } from './types';
import { runDiagnosticLines } from './surface/run/runDiagnostics';
import { failureCountOf } from './surface/run/runModel';
import { loadDiagnosticSection, type LoadDiagnosticsInput } from './loadDiagnostics';

export interface GraphDiagnosticsInput {
    status: string;
    rootId: string | null;
    graph: KnowledgeGraph | null;
    /** What is on screen after focus and the lens. */
    drawn: { nodes: number; edges: number } | null;
    /** The compact "Show all" has been pressed. */
    showAll: boolean;
    webgl: boolean;
    reducedMotion: boolean;
    mode: ViewMode;
    width: number;
    compact: boolean;
    lens: LensId;
    review: ReviewState;
    lastPhase?: string | undefined;
    /** The surface's facts (map source, data coverage, lines, scope, sync, findings); absent ⇒ that section is left out. */
    surface?: SurfaceDiagnosticsInput | undefined;
    /** The latest review run the host reported (PRD 41 A8); absent ⇒ no run line. */
    run?: StoredReviewRun | null | undefined;
    /** The first load's timings (the view's timeline and the host's trace); absent ⇒ no First load section. */
    load?: LoadDiagnosticsInput | undefined;
    rendering?: Pick<DiagnosticSection, 'lines' | 'attention'> | undefined;
    /** ISO time. */
    time: string;
}

const yn = (v: boolean): string => (v ? 'yes' : 'no');

/** `k=v, k=v` over the counted values of `keys`, sorted by key; `none` when empty. */
function counts(keys: Iterable<string>): string {
    const m = new Map<string, number>();
    for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
    return m.size ? [...m.entries()].sort(([a], [b]) => cmp(a, b)).map(([k, n]) => `${k}=${n}`).join(', ') : 'none';
}

/** Why fewer nodes are drawn than the graph holds. */
export function truncationReasons(graph: KnowledgeGraph, drawnNodes: number, compact: boolean, showAll: boolean): string[] {
    const reasons: string[] = [];
    if (drawnNodes < graph.nodes.length) reasons.push(compact && !showAll ? 'compact focus (top nodes only)' : 'max drawn nodes');
    if (graph.stats.truncated) reasons.push('graph truncated by the server');
    // The host's bound on edges and findings (`stats.bounds`): the edge cap and the folded findings. `truncated` stays node-only.
    reasons.push(...((graph.stats as { bounds?: { reasons?: string[] } }).bounds?.reasons ?? []));
    return reasons;
}

/** `k=n` pairs over the findings, sorted by kind; a folded `partition-violation` carries the true count it stands for in `params.count` (default 1). */
function findingCounts(findings: KnowledgeGraph['findings']): string {
    const m = new Map<string, number>();
    for (const f of findings) {
        const c = f.kind === 'partition-violation' ? Number((f.params as { count?: unknown } | undefined)?.count ?? 1) : 1;
        m.set(f.kind, (m.get(f.kind) ?? 0) + (Number.isFinite(c) && c > 0 ? c : 1));
    }
    return m.size ? [...m.entries()].sort(([a], [b]) => cmp(a, b)).map(([k, n]) => `${k}=${n}`).join(', ') : 'none';
}

const TITLE = 'Knowledge graph diagnostics';

/** The diagnostics as labelled groups: graph, review and last run, first load, then the surface's (coverage, lines, sync, findings). */
export function graphDiagnosticSections(i: GraphDiagnosticsInput): DiagnosticSection[] {
    const g = i.graph;
    const s = i.review;
    const graph: string[] = [`status: ${i.status}`];
    if (i.rootId) graph.push(`root: ${i.rootId}`);
    if (g) {
        graph.push(`packs: ${[...g.scope.packs].sort(cmp).join(', ') || 'none'}`);
        graph.push(`stats: nodes=${g.stats.nodes} edges=${g.stats.edges} sources=${g.stats.sources}`);
        const drawn = i.drawn ?? { nodes: g.nodes.length, edges: g.edges.length };
        const reasons = truncationReasons(g, drawn.nodes, i.compact, i.showAll);
        graph.push(`drawn: nodes=${drawn.nodes}/${g.nodes.length} edges=${drawn.edges}/${g.edges.length} · truncated: ${yn(reasons.length > 0)}`);
        if (reasons.length) graph.push(`truncation reason: ${reasons.join('; ')}`);
    }
    graph.push(`webgl: ${yn(i.webgl)} · reduced-motion: ${yn(i.reducedMotion)} · view: ${i.mode}`);
    graph.push(`container: width=${Math.round(i.width)} compact=${yn(i.compact)}`);
    if (g) {
        graph.push(`nodes by kind: ${counts(g.nodes.map((n) => n.kind))}`);
        graph.push(`edges by kind: ${counts(g.edges.map((e) => e.kind))}`);
        graph.push(`edges by origin: ${counts(g.edges.map((e) => e.origin))}`);
        graph.push(`findings by kind: ${findingCounts(g.findings)}`);
        const parts = [...new Set(g.nodes.flatMap((n) => (n.partition ? [n.partition] : [])))].sort(cmp);
        graph.push(`partitions: ${parts.join(', ') || 'none'}`);
    }
    graph.push(`lens: ${i.lens}`);

    const review: string[] = [`review: ${s.status}${(s.status === 'running' || s.status === 'stopping') && s.progress ? ` (${s.progress.phase} ${s.progress.done}/${s.progress.total})` : ''}${i.lastPhase ? ` · last phase ${i.lastPhase}` : ''}`];
    if (s.status === 'done') {
        const r = s.report;
        const perSecond = r.durationMs > 0 ? (r.extracted / (r.durationMs / 1000)).toFixed(1) : 'n/a';
        review.push(`report: extracted=${r.extracted} judged=${r.judged} readErrors=${r.readErrors} duration=${r.durationMs}ms files/s=${perSecond}`);
    }
    if (i.run) review.push(...runDiagnosticLines(i.run));
    const failed = s.status === 'error' || (i.run?.outcome === 'failed') || (i.run ? failureCountOf(i.run) > 0 : false);
    return [
        { id: 'graph', lines: [...graph, ...(i.rendering?.lines ?? [])], attention: i.rendering?.attention ?? false },
        { id: 'review', lines: review, attention: failed },
        ...(i.load ? [loadDiagnosticSection(i.load)] : []),
        ...(i.surface ? surfaceDiagnosticSections(i.surface) : []),
    ];
}

/** The diagnostics, once: the groups the tab shows and the text the clipboard gets are built from the same lines. */
export function graphDiagnostics(i: GraphDiagnosticsInput): Diagnostics {
    const sections = graphDiagnosticSections(i);
    // The title and the closing stamp are raw sections of their own, so the tab's groups stay exactly `sections`.
    const tail = [`time: ${i.time}`, ...(i.review.status === 'error' ? ['', reviewDiagnosticsText(i.review)] : [])];
    const text = diagnosticsReport(null, [
        { id: 'title', lines: [TITLE] },
        ...sections,
        { id: 'time', lines: tail },
    ]);
    return { sections, takenAt: i.time, text };
}

export const graphDiagnosticsText = (i: GraphDiagnosticsInput): string => graphDiagnostics(i).text;
