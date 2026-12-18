/**
 * `KnowledgeGraphView` — the ONE view of a knowledge graph, on every host (PRD 38 §4.6).
 *
 * A composition root: it holds the graph's state and the surface's state, and lays out the
 * parts, each its own module. Header (`surface/SurfaceHeader.tsx`: Out, the spine, search, the review
 * status and the review button); left, the lines and their stations; centre, the scene with its
 * toolbar (`surface/SceneOverlay.tsx`: views, 3D | Flat, questions, the compare bar) and the
 * projected journey stops; right, the Answer column (`surface/Drawer.tsx`: Act, then Coverage, Patterns, API,
 * Simulate, Fix, Review... as tabs), always there. The columns and the pane switch are
 * `surface/ViewColumns.tsx` and `surface/usePane.ts`. The lines and the stage's code pane hide via
 * `surface/usePanelVisibility.ts`. The cameras and the panels are registries (`surface/cameras.tsx`,
 * `surface/panels.ts`), so this file names none of them. What the chrome derives from the state
 * (the spine, the titles, the overlay's props) is `surface/useSurfaceChrome.ts`.
 *
 * Everything reflows by container width (`layout.ts`): above 1200px Code | Picture | Answer; to 901px the picture
 * plus one side column; at or under 900px one pane at a time, and the header wraps; below 840px the Lines list
 * stacks above the journey. With no reviewed folder it offers **Review a folder**.
 */

import { createPortal } from 'react-dom';
import { WorldGraphContext } from './viewSpec/worldGraph';
import { usePinpoint } from './surface/usePinpoint';
import { useWorldGraph } from './viewSpec/useWorldGraph';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Finding } from '@seanhogg/builderforce-memory/knowledge';
import { resolveLabels, fillTemplate, type KnowledgeGraphLabels } from './labels';
import { useKnowledgeGraph } from './useKnowledgeGraph';
import { currentLoadPhase, loadRunning, useFirstPaint, useHostLoadTrace, useTimedSource } from './useLoadTiming';
import { PHONE_FOCUS_NODES, lensGraph, nodeIndex } from './graphModel';
import { useGraphResident } from './compute/useGraphResident';
import { useComputed } from './compute/useComputed';
import { isSmall } from './compute/size';
import type { VisibleGraph } from './graphModel';
import { useStableGraph } from './stableGraph';
import { useContainerWidth, useRenderEnvironment } from './environment';
import { columnsOf, layoutOf, SCENE_TOP_FALLBACK } from './layout';
import { useReviewTargets } from './ReviewLauncher';
import { prefetchStage, ViewSurface } from './ViewSurface';
import { scheduleIdle } from './idle';
import { NodeSheet } from './NodeSheet';
import { cssVar } from './scene/themeColors';
import { muted } from './styles';
import { CAMERAS } from './surface/cameras';
import { SceneOverlay } from './surface/SceneOverlay';
import { ScaleLine } from './surface/ScaleLine';
import { useSyncStatus } from './surface/useSyncStatus';
import { reviewAcceptance } from './surface/reviewAcceptance';
import { useReviewsPanel } from './surface/run/useReviewsPanel';
import { ChangesChip } from './surface/changes/ChangesChip';
import { ChangesPanelContext } from './surface/changes/changesContext';
import { useChanges } from './surface/changes/useChanges';
import { RetryUploadContext } from './surface/run/useRetryUpload';
import { useZoomHost, ZoomProvider } from './surface/zoom';
import { LinesPanel } from './surface/LinesPanel';
import { foldCopyFindings } from './surface/systems';
import { DockEdge } from './surface/PanelDock';
import { useDrawer } from './surface/useDrawer';
import { usePane } from './surface/usePane';
import { ViewColumns } from './surface/ViewColumns';
import { AnswerColumn } from './surface/AnswerColumn';
import { FirstReview } from './surface/FirstReview';
import { useActFindings } from './surface/useActFindings';
import { useChangeTrackedSource } from './surface/useChangeTrackedSource';
import { useViewDiagnostics } from './surface/useViewDiagnostics';
import { useOpenSimulate } from './surface/useOpenSimulate';
import { showsTowers, useClearHighlightOutsideTower } from './surface/useShowInTower';
import { TowerLegend } from './surface/TowerLegend';
import { docStations } from './surface/transit/docs';
import { typesPresent } from './shapes';
import { groupTermini } from './surface/transit/termini';
import { WorldRoute } from './surface/WorldRoute';
import { SurfaceHeader } from './surface/SurfaceHeader';
import { TimeSlider, useHistory } from './surface/TimeSlider';
import { FlatViewContext, useFlatView } from './surface/useFlatView';
import { usePanelVisibility } from './surface/usePanelVisibility';
import { questionForLens } from './surface/questions';
import { useSurfaceActions } from './surface/useSurfaceActions';
import { useSurfaceChrome } from './surface/useSurfaceChrome';
import type { SurfaceEnv } from './surface/registry';
import { fileRefOf, stationOfRef } from './surface/stations';
import { Spine } from './surface/Spine';
import { SceneState, SceneStatus } from './surface/SceneState';
import { SurfaceFrame } from './surface/SurfaceStates';
import { EMPTY_GRAPH } from './emptyGraph';
import { useSurface } from './surface/useSurface';
import { useCompare } from './surface/useCompare';
import { useCompareActions } from './surface/useCompareActions';
import { RestructureContext } from './surface/useRestructure';
import type { ComposeFn, EvidenceSide, KnowledgeConfirm, KnowledgeGraphSource, KnowledgePanelRenderer, LensId, EditorView, SourceLocation, SourceRange, ViewMode, ViewSpec } from './types';
import type { WorkingChangesPort } from './surface/changes/types';
import type { ViewSpecReport } from './viewSpec/applyViewSpec';
import { useViewSpecWiring } from './viewSpec/useViewSpecWiring';
import { createRenderTrace, RenderTraceContext } from './renderTrace';
import { buildCodeHierarchy, type HierarchyView } from './surface/codeHierarchy';

/** Nodes a desktop view draws at most (instanced geometry is sized for it). */
const MAX_DRAWN_NODES = 2000;
export interface KnowledgeGraphViewProps {
    source: KnowledgeGraphSource;
    /** Host words over the English defaults: `resolveLabels` merges every map key by key, so a host may pass a subset. */
    labels?: Partial<KnowledgeGraphLabels>;
    /** Puts a Fix-with-agent request in the host's ONE composer. Absent ⇒ no Fix button. */
    onCompose?: ComposeFn;
    initialFocus?: string[];
    /** Open on the review launcher (a host's "Choose a folder to review" chip). */
    openReview?: boolean;
    initialLens?: LensId;
    /** The host's side panel (web: SlideOutPanel). */
    renderPanel?: KnowledgePanelRenderer;
    /** The host's destructive confirmation (web: useConfirm). */
    confirm?: KnowledgeConfirm;
    /** The host's lens subset; absent ⇒ every lens that applies to the graph. */
    lenses?: readonly LensId[];
    /** Opens a finding's line range in the host's editor. Absent ⇒ ranges are links or text. */
    onOpenSource?(location: SourceLocation): void;
    /** What the host's editor shows of a file of the root on show: the code band follows it. */
    editorView?: EditorView | null;
    /** The host's own header tools (the VS Code view switch), drawn first in the header's right group. */
    headerTools?: ReactNode;
    /** What to show (an agent's `visualizer_show`, a dossier link): applied when its identity changes, once the graph is ready (`viewSpec/applyViewSpec.ts`). */
    viewSpec?: ViewSpec;
    /** The root the spec is about: the spec waits until this root's graph is the one loaded (never applies to the previous root's). Absent = whatever is loaded. */
    viewSpecRootId?: string;
    /** Told what the spec did (and which spec): the fields applied, what it named that the graph lacks or cannot confirm, the fields the view cannot show. */
    onViewApplied?(report: ViewSpecReport, spec: ViewSpec): void;
    /**
     * What the project's agents are writing (`surface/changes/`). With a port the header shows the Changes chip (once something is written) and the Answer column
     * gets a Changes sheet that the chip, and the first write, open. Absent => no chip and no sheet.
     */
    changes?: WorkingChangesPort;
}

const EMPTY_VISIBLE: VisibleGraph = { nodes: [], edges: [] };

export function KnowledgeGraphView(props: KnowledgeGraphViewProps) {
    const [trace] = useState(createRenderTrace);
    return <RenderTraceContext.Provider value={trace.record}><KnowledgeGraphSurface {...props} renderTrace={trace} /></RenderTraceContext.Provider>;
}

function KnowledgeGraphSurface({
    source: rawSource, labels: partial, onCompose, initialFocus, openReview, initialLens, renderPanel, confirm, lenses: lensSubset, onOpenSource, editorView, headerTools, viewSpec, viewSpecRootId, onViewApplied,
    changes, renderTrace,
}: KnowledgeGraphViewProps & { renderTrace: ReturnType<typeof createRenderTrace> }) {
    const labels = useMemo(() => resolveLabels(partial), [partial]);
    // First-load triage: the graph's calls are timed (one wrapper per source), and the host's trace is read while a load runs.
    // Every fix applied from here adds its files to the changed-since-review set (`useChangeTrackedSource`).
    const tracked = useChangeTrackedSource(rawSource), source = tracked.source;
    const timing = useTimedSource(source);
    const kg = useKnowledgeGraph(timing.source, {
        ...(initialLens ? { initialLens } : {}), ...(initialFocus ? { initialFocus } : {}), ...(lensSubset ? { lenses: lensSubset } : {}),
    });
    useEffect(() => { tracked.rootRef.current = kg.rootId; }, [tracked.rootRef, kg.rootId]);
    useFirstPaint(timing.timeline, kg.status, kg.stale, !!source.snapshot);
    const hostTrace = useHostLoadTrace(source, loadRunning(kg.status, kg.stale, kg.refreshFailed));
    const rootRef = useRef<HTMLElement>(null);
    const width = useContainerWidth(rootRef);
    const env = useRenderEnvironment();
    useEffect(() => {
        if (env.webgl && kg.status === 'loading') return scheduleIdle(() => prefetchStage(renderTrace.record));
        return undefined;
    }, [env.webgl, kg.status, renderTrace]);
    const [chosen, setMode] = useState<ViewMode | null>(null);
    const [hierarchy, setHierarchy] = useState<HierarchyView>('architecture');
    const [codeLocation, setCodeLocation] = useState<{ root: string; ref: string } | null>(null);
    const [showAll, setShowAll] = useState(false), [tracing, setTracing] = useState(false), [stageFallen, setStageFallen] = useState(false);
    const targets = useReviewTargets(source); // read ONCE: the empty state's launcher uses it
    const sync = useSyncStatus(source, kg.rootId, kg.graph, kg.sourcesTick); // read ONCE: the pill, the banner and the Sync drawer share it
    const lastAcceptance = useRef('');
    useEffect(() => {
        if (kg.status !== 'ready' || kg.stale || !kg.graph) return;
        const result = reviewAcceptance(kg.graph, sync.status);
        const report = JSON.stringify({ rootId: kg.graph.scope.rootId, ...result });
        if (lastAcceptance.current === report) return;
        lastAcceptance.current = report;
        renderTrace.record('review acceptance', report);
    }, [kg.graph, kg.status, kg.stale, renderTrace, sync.status]);
    const zoom = useZoomHost();

    // ONE compare state (PRD 43 C5): Before/After, a restructure and a picked commit all drive it. A two-graph comparison draws ONE union graph for its whole run.
    const history = useHistory(source, kg.rootId);
    const compare = useCompare({ source, rootId: kg.rootId, current: kg.graph, baseline: kg.baseline, commits: history.commits });
    const keepsBaseline = !!source.baseline || !!source.snapshot;
    const shown = compare.view?.graph ?? kg.graph;
    // null until a graph arrives; the frame is drawn regardless. The findings of stray copies are folded away (PRD 41 A9).
    const real = shown ? foldCopyFindings(shown) : shown;
    const graph = real ?? EMPTY_GRAPH;
    const rootTitle = kg.scopes.find((scope) => scope.rootId === graph.scope.rootId)?.title ?? graph.scope.rootId;
    const codeFiles = useMemo(() => buildCodeHierarchy(graph, rootTitle, labels.surface.layers), [graph, rootTitle, labels.surface.layers]);
    const codeRef = codeLocation?.root === graph.scope.rootId ? codeLocation.ref : null;
    useEffect(() => {
        if (!real) return;
        const areas = new Set<string>();
        let sourceFiles = 0;
        for (const file of codeFiles.values()) {
            if (file.isCode) sourceFiles += 1;
            for (const group of file.architecture) if (group.id.startsWith('area:')) areas.add(group.id);
        }
        renderTrace.record('code hierarchy ready', `root=${real.scope.rootId} files=${codeFiles.size}/${real.stats.sources} sourceFiles=${sourceFiles} otherFiles=${codeFiles.size - sourceFiles} areaGroups=${areas.size} source=${real.stats.truncated && real.outline ? 'graph outline' : 'graph nodes'}`);
    }, [real, codeFiles, renderTrace]);
    const selectCode = (ref: string | null) => {
        const file = ref ? codeFiles.get(fileRefOf(ref)) : undefined;
        if (file) renderTrace.record('code selected', `view=${hierarchy} file=${file.path} groups=${file.architecture.map((group) => group.name).join(' > ')}`);
        setCodeLocation(ref ? { root: graph.scope.rootId, ref } : null);
    };
    useGraphResident(real); // registered in this render so the cameras' subsets find it; posted to the worker early
    useGraphResident(kg.baseline?.graph ?? null); // the Before/After twin the surface also reads
    const side = compare.showingBefore ? 'baseline' as const : 'current' as const;
    const evidenceFor = useMemo(() => (source.evidence ? (f: Finding, s: EvidenceSide) => source.evidence!(f, s) : undefined), [source]);
    const evidenceOf = useMemo(() => (evidenceFor ? (f: Finding) => evidenceFor(f, side) : undefined), [evidenceFor, side]);
    const { lens, selected } = kg;
    // The commit scrubber: the commit picked marks the stations it changed (the "changed" question and metric); on the stage it is paint only.
    const changed = useMemo(() => new Set(compare.picked?.refs ?? []), [compare.picked]);
    const symbols = useMemo(() => (source.symbolsOf && kg.rootId ? async (refs: string[]) => {
        const start = performance.now();
        const detail = `root=${kg.rootId} files=${refs.length}`;
        renderTrace.record('symbols requested', detail);
        try {
            const records = await source.symbolsOf!(kg.rootId!, refs);
            renderTrace.record('symbols loaded', `${detail} records=${records.length} elapsed=${Math.round(performance.now() - start)}ms`);
            return records;
        } catch (error) {
            renderTrace.record('symbols failed', detail, error instanceof Error ? error : new Error(String(error)));
            throw error;
        }
    } : undefined), [source, kg.rootId, renderTrace]);
    const readSource = useMemo(() => (source.readSource && kg.rootId ? (path: string, range: SourceRange) => source.readSource!(kg.rootId!, path, range) : undefined), [source, kg.rootId]);
    const readSourceAt = useMemo(() => (source.readSourceAt && kg.rootId ? (path: string, rev: string, range: SourceRange) => source.readSourceAt!(kg.rootId!, path, rev, range) : undefined), [source, kg.rootId]);
    const surface = useSurface(graph, compare.showingBefore ? null : kg.baseline?.graph ?? null, { worldCamera: chosen === null || chosen === 'transit', question: questionForLens(kg.requested.id), focus: kg.focus, changed, symbols, readSource, readSourceAt, editorView, repoConfigName: labels.surface.repoConfig, communityFallback: labels.communityFallback });
    // The question follows the lens in effect: a requested lens the graph cannot show falls back, and the pills must say which one is on.
    const lensInEffect = lens.id, lensAsked = kg.requested.id, setQuestion = surface.setQuestion;
    useEffect(() => {
        const q = questionForLens(lensInEffect);
        if (q && lensInEffect !== lensAsked) setQuestion(q);
    }, [lensInEffect, lensAsked, setQuestion]);
    const layout = useMemo(() => layoutOf(width), [width]);
    const compact = layout.compact;
    const surfaceEnv: SurfaceEnv = { webgl: env.webgl, reducedMotion: env.reducedMotion, hasLines: surface.lines.lines.length > 0, hasBuildings: surface.stations.stations.length > 0, hasSymbolScope: surface.drill.stack.some((frame) => frame.level === 'class'), compact, hasRun: !!source.runs || !!source.review || keepsBaseline, hasAgentRuns: !!source.agentRuns, hasDomains: !!source.domains && !!source.organizeDomains, hasChanges: !!changes };
    const worldShell = useContext(WorldGraphContext);
    const cameras = CAMERAS.filter((c) => c.available(graph, surfaceEnv) || (worldShell && env.webgl && c.id === 'transit'));
    const mode: ViewMode = cameras.find((c) => c.id === chosen)?.id ?? cameras.find((c) => c.id === 'transit')?.id ?? 'graph';
    const stageCamera = !!real && !!cameras.find((c) => c.id === mode)?.placement;
    // Selecting a node already inside the drawn set must not change the arrays the cameras key their layouts on.
    const focusKeep = useMemo(() => [...kg.focus, ...(selected ? [selected] : [])], [kg.focus, selected]);
    // Up to ~360 ms on a large graph: computed in the worker (in the same render for a small one), the previous drawn set staying until the new one lands.
    const focused = useComputed('focus', { graph, max: compact && !showAll ? PHONE_FOCUS_NODES : MAX_DRAWN_NODES, keep: focusKeep }, [graph, compact, showAll, focusKeep], EMPTY_VISIBLE, { inline: isSmall(graph), scope: [graph] }).value ?? EMPTY_VISIBLE;
    const visible = useStableGraph(focused);
    const drawn = useMemo(() => lensGraph(visible, lens), [visible, lens]);
    const index = useMemo(() => nodeIndex(graph), [graph]);
    const act = useActFindings(graph, surface, lens, source);
    const titleOf = (rootId: string) => kg.scopes.find((s) => s.rootId === rootId)?.title ?? rootId;
    // The ONE 3D / Flat switch (PRD 43 C4); Show in tower goes to 3D through it.
    const flatView = useFlatView();
    const { select, show, pickLens, pickQuestion, pinpointed, unpin, showInTower } = useSurfaceActions(kg, surface, () => setTracing(false), { ids: cameras.map((c) => c.id), set: setMode, setFlat: flatView.setFlat });
    useClearHighlightOutsideTower(mode, surface.towers, surface.setHighlight);
    // A ViewSpec moves the view through the same setters a person's picks use; it waits for the graph and its stations.
    useViewSpecWiring({
        spec: viewSpec, specRootId: viewSpecRootId, onViewApplied, kg, real, graph, index, surface, labels, cameras: cameras.map((c) => c.id), onOpenSource, setCamera: setMode, pickLens, select,
    });
    // The open drawer is the surface's, so the header, the Act rail and the path strip all open one the same way.
    const panel = surface.panel;
    // The Reviews panel (PRD 41 A8): its tab, run record, Retry upload and open / close rules are one hook.
    const reviewsPanel = useReviewsPanel({ kg, surface, source, keepsBaseline, refreshSync: sync.refresh, openReview });
    const { retryUpload, runRead, setPanel, openReviews } = reviewsPanel;
    const lastReviewedAt = kg.scopes.find((x) => x.rootId === kg.rootId)?.lastReviewedAt;
    // The working-changes port (AE-G084): the header chip, the Changes sheet's context and the first-write auto-open; all null without a port.
    const changesWiring = useChanges(changes, { kg, panel, setPanel, comparing: !!compare.view, targets, stageCamera, stageFallen });
    const chrome = useSurfaceChrome({
        kg, surface, graph, labels, layout, index, titleOf, select, cameras, mode, setMode, zoom: zoom.api, pickQuestion, pickLens, lens,
        visibleNodes: visible.nodes.length, showAll, setShowAll, hierarchy: stageCamera ? hierarchy : undefined, codeFiles, codeRef, selectCode,
    });
    const { diagnostics, copyDiagnostics } = useViewDiagnostics({
        kg, source, timing, hostTrace, renderTrace, real, drawn: { nodes: drawn.nodes.length, edges: drawn.edges.length }, showAll, env, mode, width, compact, lens, surface, act,
        scopeName: chrome.scopeName, sync: sync.status, run: runRead.live,
    });

    const [stageAttempt, setStageAttempt] = useState(0);
    const [layoutPending, setLayoutPending] = useState(false);
    // The shell's Pinpoint button reads through the same hook as the toolbar's screenshot picker.
    const shellPinpoint = usePinpoint(source, kg.rootId, (refs) => pinpointed(refs)).run;
    const reviewStarts = useMemo(() => {
        const starts = runRead.history.runs.map((r) => r.startedAt);
        return runRead.live && !starts.includes(runRead.live.startedAt) ? [...starts, runRead.live.startedAt] : starts;
    }, [runRead.history.runs, runRead.live]);
    const world = useWorldGraph({ kg, history: history.commits, historyLoading: history.loading, compare, labels, run: runRead.live,
        phase: currentLoadPhase(hostTrace.trace, kg.rootId), fallen: stageFallen, pending: layoutPending,
        back: () => { setStageFallen(false); setMode('transit'); surface.drill.climb(0); setStageAttempt(n => n + 1); }, diagnostics: () => diagnostics().text, hasChanges: !!changes, panel, setPanel, question: pickQuestion,
        setPreset: surface.setPreset, reviewStarts, pinpoint: source.pinpoint ? shellPinpoint : undefined,
        flat: flatView.flat, setFlat: (next: boolean) => onFlat(next), showView: (id: string) => {
            const camera = cameras.find((c) => c.id === id);
            if (camera) setMode(camera.id);
            return !!camera;
        }, noWebgl: !!env.checked && !env.webgl });

    const hasLines = surface.lines.lines.length > 0;
    // The marks the map draws beyond the channels, so the legend can explain them.
    const legendExtras = useMemo(() => ({
        deadEnd: groupTermini(surface.lines.lines, surface.stations.byId, graph).some((t) => t.deadEnd),
        docs: docStations(graph, surface.stations).size > 0,
        types: typesPresent(surface.types.values()),
    }), [surface.lines, surface.stations, surface.types, graph]);
    const noHits = kg.hits && kg.hits.length === 0 ? kg.query : null;
    const linesPanel = (rail: boolean) => (
        <LinesPanel
            lines={surface.lines} stations={surface.stations} overlay={surface.overlay} labels={labels} lineId={surface.line?.id ?? null} rail={rail}
            selectedStation={surface.station?.id ?? null}
            onSelectLine={(id) => { selectCode(null); kg.select(null); surface.drill.climb(0); surface.selectLine(id); }}
            onSelectStation={(id) => { selectCode(null); kg.select(null); surface.drill.climb(0); surface.selectStation(id); pane.showPicture(); }}
            coverage={surface.coverage} extras={legendExtras} kinds={mode === 'system' ? graph.findings.map((f) => f.kind) : undefined} findings={graph.findings}
        />
    );
    const panels = usePanelVisibility();
    // On the transit map "3D" means towers. The stage's tilt is driven by `flat` alone (useFlatTilt); `surface.towers` (the highlight, the legend)
    // is set in the SAME handler that changes `flat` - one commit, never a commit behind - and re-derived when the camera changes.
    const setTowers = surface.setTowers;
    const onFlat = (next: boolean) => {
        flatView.setFlat(next);
        if (mode === 'transit' || mode === 'map') setTowers(!next);
    };
    useEffect(() => { if (mode === 'transit' || mode === 'map') setTowers(!flatView.flat); }, [mode, flatView.flat, setTowers]);
    // The ONE Answer column's tabs: a panel opened from anywhere (`setPanel`) picks that tab; no panel is the Act tab.
    const drawer = useDrawer(panel, setPanel);
    const openSimulate = useOpenSimulate(surface, setPanel);
    const changedStations = new Set([...changed].flatMap((r) => stationOfRef(surface.stations, r) ?? [])).size;
    const actions = useCompareActions({ compare, current: kg.graph, graph, index, surface, symbols, labels, select, openSimulate });
    // The compare bar (the commit scrubber) shows only while "What changed?" is asked or a commit is picked.
    const showTime = surface.question === 'changed' || compare.picked !== null;
    const overlay = (
        <SceneOverlay
            {...chrome.overlayProps} narrow={stageCamera || layout.phone} flat={flatView.flat} onFlat={onFlat}
            time={!world && showTime ? <TimeSlider commits={history.commits} capped={history.total} picked={compare.picked?.sha ?? null} labels={labels} changedStations={changedStations} onPick={(sha) => { compare.pickCommit(sha); if (sha) pickQuestion('changed'); }} onClose={() => { compare.pickCommit(null); pickQuestion('where'); }} /> : undefined}
        />
    );
    const leftDock = !stageCamera && hasLines && !layout.linesStacked;
    const stackLines = !stageCamera && hasLines && layout.linesStacked;
    const journey = hasLines && panel !== 'simulate' ? <WorldRoute path={surface.path} step={surface.step} labels={labels}
        onStep={(step) => { selectCode(null); kg.select(null); surface.drill.climb(0); surface.setStep(step); }} pathTitle={chrome.pathTitle} stations={surface.stations.byId} /> : null;
    const notice = !world && <SceneStatus stale={kg.stale} refreshFailed={kg.refreshFailed} labels={labels} onRetry={kg.reload} onRun={real && !kg.running ? kg.run : undefined} />;
    // Code | Picture | Answer (PRD design `#main`): three columns when wide, the picture plus ONE side column to 1200px, one pane at a time at ≤900px. The switch, the code slot
    // the stage reads and the Answer column are all `usePane`'s, so they never disagree. With no graph the Answer exists for ONE panel: Reviews (a review started from the
    // empty state opens it, as `useReviewsPanel` documents); Act and the rest need a graph.
    const pane = usePane({ columns: columnsOf(width), hasCode: stageCamera, hasAnswer: !!real || panel === 'run', panel, wideCode: panels.visibility.code, onWideCode: () => panels.toggle('code') });
    const { codeShown, toggleCode } = pane;
    const panes = pane.items.length > 1 ? { pane: pane.pane, items: pane.items, onPane: pane.setPane } : undefined;

    return (
        <FlatViewContext.Provider value={flatView.setFlat}><RestructureContext.Provider value={actions.restructureFinding}><RetryUploadContext.Provider value={retryUpload}><ChangesPanelContext.Provider value={changesWiring.panel}>
        <SurfaceFrame ref={rootRef} label={labels.regionLabel}>
            {!world && <SurfaceHeader
                kg={kg} source={source} labels={labels} graph={graph} surface={surface} env={surfaceEnv} wrapped={layout.drawerSheet} sync={sync.status}
                run={runRead.live} onOpenReviews={openReviews} outTo={chrome.out.to} onOut={chrome.out.onOut}
                panes={panes} diagnostics={copyDiagnostics}
                headerTools={<><ChangesChip changes={changesWiring.surface} labels={labels} narrow={layout.drawerSheet} />{headerTools}</>}
                spine={<Spine labels={labels} items={chrome.spineItems} roots={{ scopes: kg.scopes, rootId: kg.rootId, onRoot: kg.selectRoot }} onPick={chrome.onSpinePick} />}
                askName={chrome.askName}
                onSearch={(q) => void kg.search(q)} onSelect={select} onMatches={pinpointed} onClear={unpin} onCompose={onCompose} targets={targets}
            />}
            {noHits !== null && <p role="status" style={{ ...muted, margin: 0, padding: '4px 12px' }}>{fillTemplate(labels.searchNoHits, { query: noHits })}</p>}
            <ViewColumns
                pane={pane} world={world} showAnswer={world?.tab !== 'selected'}
                answer={(column) => (
                    <AnswerColumn
                        column={column} kg={kg} source={source} labels={labels} graph={graph} env={surfaceEnv} surface={surface} drawer={drawer} act={act} mode={mode} lens={lens} cameras={cameras.map((c) => c.id)}
                        scopeName={chrome.scopeName} pathTitle={chrome.pathTitle} rootTitle={titleOf(graph.scope.rootId)} diagnostics={diagnostics} sync={sync} sourcesTick={kg.sourcesTick} history={history}
                        reviewsPanel={reviewsPanel} targets={targets} lastReviewedAt={lastReviewedAt} revision={keepsBaseline ? compare.revision : undefined} evidence={evidenceFor} evidenceOf={evidenceOf}
                        onOpenSource={onOpenSource} onCompose={onCompose} onCamera={setMode} onShow={show} onPickQuestion={pickQuestion} onPickLens={pickLens}
                    />
                )}
                overlay={<FirstReview kg={kg} source={source} labels={labels} targets={targets} hasGraph={!!real} lastReviewedAt={lastReviewedAt} sync={sync.status} run={runRead.live} history={runRead.history.runs} narrow={layout.phone} />}
                stage={<>
                    {!world && leftDock && (
                        <DockEdge slot="left" shown={panels.visibility.left} onToggle={panels.toggle} labels={labels}>
                            {linesPanel(true)}
                        </DockEdge>
                    )}
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                        {!stageCamera && layout.phone && overlay}{(!world || compare.state?.source !== 'commit') && actions.bar}
                        <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
                            {/* Below the floating controls in every camera: `--kg-scene-top` is the measured height `SceneOverlay` publishes on this box (a phone stacks them in flow, so 0). */}
                            <div data-testid="kg-scene-box" style={{ position: 'absolute', top: stageCamera || layout.phone ? 0 : `var(--kg-scene-top, ${SCENE_TOP_FALLBACK})`, right: 0, bottom: 0, left: 0, overflow: 'auto' }}>
                                {real ? (
                                    <ZoomProvider host={zoom}>
                                        <ViewSurface key={stageAttempt}
                                            mode={mode} graph={graph} drawn={drawn} lens={lens} labels={labels} rootTitle={titleOf(graph.scope.rootId)} agentRuns={source.agentRuns}
                                            selected={selected} focus={kg.focus} reducedMotion={env.reducedMotion} surface={surface} onSelect={select} onShow={show} onCamera={setMode} cameras={cameras.map((c) => c.id)}
                                            onCompose={onCompose} evidence={evidenceOf} onOpenSource={onOpenSource}
                                            codeShown={world ? !!world.editor : codeShown} onToggleCode={world ? () => world.choose(world.editor ? 'selected' : 'editor') : toggleCode} onSimulate={actions.onSimulate} onRestructure={actions.onRestructure} restructureLoading={actions.restructureStatus === 'loading'} compare={compare.view} changesPaint={changesWiring.surface?.paint} onStageFallen={setStageFallen} onLayoutPending={world ? setLayoutPending : undefined} flat={flatView.flat}
                                            lines={!world && stageCamera && hasLines ? linesPanel(false) : undefined} hierarchy={hierarchy} onHierarchy={setHierarchy}
                                            codeFiles={codeFiles} codeRef={codeRef} onCodeRef={selectCode}
                                            tools={stageCamera ? overlay : undefined} journey={stageCamera ? journey : undefined} notice={stageCamera ? notice : undefined}
                                            scale={<span data-testid="kg-scale-note"><ScaleLine {...chrome.scaleProps} /></span>}
                                        />
                                    </ZoomProvider>
                                ) : !world && (
                                    <SceneState status={kg.status} labels={labels} source={source} targets={targets} review={null} reviewStatus={kg.review.state.status} start={kg.review.start} openReview={openReview} onRetry={kg.reload}
                                        loading={{ phase: currentLoadPhase(hostTrace.trace, kg.rootId), diagnostics: () => diagnostics().text }}
                                        onSeed={kg.notHere?.canSeed && kg.rootId ? () => kg.review.start({ rootId: kg.rootId!, seed: true }) : undefined} onRun={kg.run} />
                                )}
                                {!stageCamera && notice}
                            </div>
                            {!stageCamera && !layout.phone && overlay}
                            {surface.highlight && showsTowers(mode, surface.towers) && <TowerLegend highlight={surface.highlight} labels={labels} compact={layout.compact} onClose={() => surface.setHighlight(null)} />}
                        </div>
                        {!world && stackLines && (
                            <DockEdge slot="left" shown={panels.visibility.left} onToggle={panels.toggle} labels={labels} below>
                                <div style={{ padding: 12, maxHeight: 260, overflow: 'auto', borderTop: `1px solid ${cssVar('border')}`, background: cssVar('panel') }}>{linesPanel(false)}</div>
                            </DockEdge>
                        )}
                        {!stageCamera && journey}
                    </div>
                </>}
            />
            {world?.open && world.tab === 'selected' && world.panel && !selected && !stageCamera && createPortal(<p>{world.copy.emptySelected}</p>, world.panel)}
            <NodeSheet
                graph={graph} index={index} selected={selected} tracing={tracing} labels={labels} source={source} confirm={confirm} renderPanel={world ? p => p.open && world.open && world.tab === 'selected' && world.panel
                    ? createPortal(<><h3>{p.title}</h3>{p.headerActions}{p.children}</>, world.panel) : null : renderPanel}
                compact={layout.compact} onClose={() => { setTracing(false); kg.select(null); }} onTrace={() => setTracing((v) => !v)} onSelect={select} onChanged={kg.reload} onShow={show}
                onResolve={surface.resolve}
                onShowInTower={showInTower} onOpenSource={onOpenSource}
            />
        </SurfaceFrame>
        </ChangesPanelContext.Provider></RetryUploadContext.Provider></RestructureContext.Provider></FlatViewContext.Provider>
    );
}
