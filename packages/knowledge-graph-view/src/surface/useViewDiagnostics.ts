/**
 * The view's diagnostics for a report (the header's Copy diagnostics and the Reviews panel's Diagnostics tab): everything the root knows, gathered in the one
 * `graphDiagnostics` call, read at the moment of the press. A failed host read is recorded in the load timeline (the copy says it), never dropped.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { errorText } from '../firstLoadGate';
import { graphDiagnostics } from '../graphDiagnostics';
import { lensFindings, type LensDef } from '../lenses';
import type { LoadTrace } from '../loadTraceTypes';
import type { createRenderTrace } from '../renderTrace';
import type { KnowledgeGraphSource, StoredReviewRun, SyncStatus, ViewMode } from '../types';
import type { KnowledgeGraphState } from '../useKnowledgeGraph';
import type { useHostLoadTrace, useTimedSource } from '../useLoadTiming';
import { fixQueueCounts } from './fix/fixModes';
import type { ActFindings } from './useActFindings';
import type { SurfaceModel } from './useSurface';

export interface ViewDiagnosticsInput {
    kg: KnowledgeGraphState;
    source: KnowledgeGraphSource;
    timing: ReturnType<typeof useTimedSource>;
    hostTrace: ReturnType<typeof useHostLoadTrace>;
    renderTrace: ReturnType<typeof createRenderTrace>;
    /** The graph on screen, or null before one arrives. */
    real: KnowledgeGraph | null;
    drawn: { nodes: number; edges: number };
    showAll: boolean;
    env: { webgl: boolean; reducedMotion: boolean };
    mode: ViewMode;
    width: number;
    compact: boolean;
    lens: LensDef;
    surface: SurfaceModel;
    act: ActFindings;
    scopeName: string | null;
    sync: SyncStatus | null;
    run: StoredReviewRun | null;
}

export interface ViewDiagnostics {
    /** `freshHost`: the host trace read just now; undefined ⇒ the latest poll's. */
    diagnostics(freshHost?: LoadTrace | null): ReturnType<typeof graphDiagnostics>;
    /** The header's Copy diagnostics, in every status: reads the host's trace (and its persisted log) at the moment of the press. */
    copyDiagnostics(): Promise<string>;
}

export function useViewDiagnostics(i: ViewDiagnosticsInput): ViewDiagnostics {
    const { kg, source, real, surface, lens } = i;
    const scope = kg.scopes.find((x) => x.rootId === kg.rootId);
    const diagnostics = (freshHost?: LoadTrace | null) => graphDiagnostics({
        status: kg.status, rootId: kg.rootId, graph: real, drawn: i.drawn,
        showAll: i.showAll, webgl: i.env.webgl, reducedMotion: i.env.reducedMotion, mode: i.mode, width: i.width, compact: i.compact, lens: lens.id,
        review: kg.review.state, lastPhase: kg.review.lastPhase, run: i.run, time: new Date().toISOString(),
        load: { timeline: i.timing.timeline.snapshot(), host: freshHost !== undefined ? freshHost : source.loadTrace ? i.hostTrace.latest() : undefined },
        rendering: i.renderTrace.snapshot(),
        ...(real ? {
            surface: {
                graph: real, stations: surface.stations, lines: surface.lines, coverage: surface.coverage, scopeName: i.scopeName, scope: surface.scope,
                lensFindings: lensFindings(lens, real).length, listedFindings: i.act.listedFindings.length, queue: fixQueueCounts(i.act.findings, real.findings.length, i.act.resolvedFixes),
                sync: i.sync, lastReviewedAt: scope?.lastReviewedAt, mapFrom: scope?.serverOnly ? 'server-only' : source.mapSource,
            },
        } : {}),
    });
    const copyDiagnostics = async (): Promise<string> => diagnostics(source.loadTrace
        ? await source.loadTrace().catch((error: unknown) => { i.timing.timeline.decide({ kind: 'error', reason: `host loadTrace failed: ${errorText(error)}` }); return null; })
        : undefined).text;
    return { diagnostics, copyDiagnostics };
}
