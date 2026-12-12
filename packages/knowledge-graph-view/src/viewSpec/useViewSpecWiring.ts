/**
 * The root's wiring of `useViewSpec`: what the view can show (`ViewSpecContext`), the setters the plan runs through (the same ones a person's picks use), when the graph is
 * ready to be addressed, and what answers the ask when it never will be. Kept beside the hook so the root only hands over its state.
 *
 * Ready = the graph is loaded, current, has its stations (or has no nodes), and is the root the spec asked for (`specRootId`; the previous root's graph must not take it).
 * A terminal graph state (empty, failed, not reviewed here) is reported at once with that state's own title, so the host's ask is answered rather than timing out.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { pathOf } from '../graphModel';
import type { KnowledgeGraphLabels } from '../labels';
import type { SurfaceModel } from '../surface/useSurface';
import { stationOfRef } from '../surface/stations';
import type { LensId, SourceLocation, ViewMode, ViewSpec } from '../types';
import type { KnowledgeGraphState } from '../useKnowledgeGraph';
import type { ViewSpecReport } from './applyViewSpec';
import { useViewSpec } from './useViewSpec';

export interface ViewSpecWiringArgs {
    spec: ViewSpec | undefined;
    /** The root the spec is about; the spec waits until this root's graph is the one loaded. */
    specRootId: string | undefined;
    onViewApplied: ((report: ViewSpecReport, spec: ViewSpec) => void) | undefined;
    kg: KnowledgeGraphState;
    /** The graph drawn (null until one arrives) and its node index. */
    real: KnowledgeGraph | null;
    graph: KnowledgeGraph;
    index: ReadonlyMap<string, unknown>;
    surface: SurfaceModel;
    labels: KnowledgeGraphLabels;
    cameras: readonly ViewMode[];
    onOpenSource: ((location: SourceLocation) => void) | undefined;
    setCamera(mode: ViewMode): void;
    pickLens(id: LensId): void;
    select(ref: string): void;
}

/** The title of a status that will never become ready, or undefined while the graph may still arrive. */
function terminalMessage(status: KnowledgeGraphState['status'], labels: KnowledgeGraphLabels): string | undefined {
    switch (status) {
        case 'empty': return labels.emptyTitle;
        case 'load-failed': return labels.loadFailedTitle;
        case 'error': return labels.errorTitle;
        case 'not-here': return labels.notHereTitle;
        default: return undefined;
    }
}

export function useViewSpecWiring(a: ViewSpecWiringArgs): void {
    const { kg, graph, index, surface, real } = a;
    const rootMatches = !a.specRootId || graph.scope.rootId === a.specRootId;
    const ready = kg.status === 'ready' && !!real && !kg.stale && rootMatches && (surface.stations.stations.length > 0 || graph.nodes.length === 0);
    useViewSpec({
        spec: a.spec, ready, onViewApplied: a.onViewApplied, blocked: ready ? undefined : terminalMessage(kg.status, a.labels),
        context: {
            cameras: a.cameras, lenses: kg.lenses.map((l) => l.id), hasRef: (ref) => index.has(ref) || !!graph.stats.truncated, isLoaded: (ref) => index.has(ref),
            stationOf: (ref) => stationOfRef(surface.stations, ref), pathOf: (ref) => pathOf(ref), canOpenSource: !!a.onOpenSource,
        },
        actions: {
            setCamera: a.setCamera, pickLens: a.pickLens, enterScope: surface.drill.enterPath, focusRefs: kg.focusRefs, select: a.select,
            colourBy: (metric) => surface.setChannel('colour', metric), openSource: (location) => a.onOpenSource?.(location),
        },
    });
}
