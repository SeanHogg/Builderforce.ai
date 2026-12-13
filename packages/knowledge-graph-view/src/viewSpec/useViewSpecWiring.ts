/**
 * The root's wiring of `useViewSpec`: what the view can show (`ViewSpecContext`), the setters the plan runs through (the same ones a person's picks use), when the graph is
 * ready to be addressed, and what answers the ask when it never will be. Kept beside the hook so the root only hands over its state.
 *
 * Ready = the graph is loaded, current, has its stations folded (`stationsStatus === 'ready'`; zero stations applies), and is the root the spec asked for (`specRootId`; the previous root's graph must not take it).
 * A terminal graph state (empty, failed, not reviewed here) is reported at once with that state's own title, so the host's ask is answered rather than timing out.
 */

import { useEffect, useRef } from 'react';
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
        case 'idle': return labels.viewSpecNotRun;
        default: return undefined;
    }
}

export function useViewSpecWiring(a: ViewSpecWiringArgs): void {
    const { kg, graph, index, surface, real, spec, specRootId } = a;
    // A spec that names another root opens that root first (once per spec: afterwards the person may pick a root freely).
    const selectedFor = useRef<ViewSpec | undefined>(undefined);
    const known = !!specRootId && kg.scopes.some((s) => s.rootId === specRootId);
    const { selectRoot } = kg;
    const rootless = kg.status === 'error' || kg.status === 'empty';
    useEffect(() => {
        // No root is opened while the scopes read failed or none are listed: the old list says nothing, and the ask is answered below.
        if (!spec || !specRootId || !known || rootless || selectedFor.current === spec) return;
        selectedFor.current = spec;
        if (kg.rootId !== specRootId) selectRoot(specRootId);
    }, [spec, specRootId, known, rootless, kg.rootId, selectRoot]);
    const rootMatches = !specRootId || graph.scope.rootId === specRootId;
    // A failed refresh leaves the last graph on screen (stale + refreshFailed): that graph is what there is to apply the spec to.
    const current = !kg.stale || kg.refreshFailed;
    // The stations are folded (zero of them is a fold that found none: the spec then draws what it can from the nodes); a fold still running waits, a failed one is blocked below.
    const ready = kg.status === 'ready' && !!real && current && rootMatches && surface.stationsStatus === 'ready';
    // What answers the ask when the graph will never be ready. A state that belongs to a root (`statusRootId`) blocks the spec only when it is the spec's root:
    // the previous root's `not-here`, failure or station fold says nothing about the root asked for, even in the render after `selectRoot`. A state about no
    // root (the scopes failed, none are listed) blocks any spec.
    const forSpecRoot = !specRootId || kg.statusRootId === specRootId;
    // The spec's root was reached and the person then opened another before the spec applied: answered now, not left to the host's timeout.
    const reached = useRef<ViewSpec | undefined>(undefined);
    useEffect(() => { if (spec && specRootId && kg.rootId === specRootId) reached.current = spec; }, [spec, specRootId, kg.rootId]);
    const switchedAway = !!spec && !!specRootId && reached.current === spec && kg.rootId !== specRootId;
    // Only the host's fresh scopes can say a root is not listed (the last-seen list a first paint borrows may lack it); a scopes read that FAILED can say nothing
    // about it, so the ask is answered with the failure. Checked before `switchedAway`: a root the fresh scopes drop is unknown, not "changed".
    const unknownRoot = !!specRootId && !known && (kg.scopesState === 'fresh' || kg.scopesState === 'failed');
    // A stale last-seen graph's failed fold says nothing while the fresh read is in flight (`current`).
    const stationsFailed = kg.status === 'ready' && current && surface.stationsStatus === 'failed' && real?.scope.rootId === (specRootId ?? real?.scope.rootId);
    const blocked = ready ? undefined
        : rootless ? terminalMessage(kg.status, a.labels)
        : unknownRoot ? (kg.scopesState === 'failed' ? a.labels.errorTitle : a.labels.viewSpecRootUnknown)
        : switchedAway ? a.labels.viewSpecRootChanged
        : forSpecRoot ? terminalMessage(kg.status, a.labels) ?? (stationsFailed ? a.labels.viewSpecStationsFailed : undefined)
        : undefined;
    useViewSpec({
        spec: a.spec, ready, onViewApplied: a.onViewApplied, blocked,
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
