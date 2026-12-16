import { createPortal } from 'react-dom';
import { WorldGraphContext } from '../../viewSpec/worldGraph';
/**
 * Hosts the shared stage across camera changes. The worker places the same marks for each
 * camera. The World placement also supplies the current building's elevator and rooms.
 * The graph, paint, selection, and drills come from useSurface and useStageWiring.
 * The left code dock shares the stage width on wide boxes and switches panes on narrow ones.
 */

import { isWorldCamera } from '../../compute/tasks/placement/request';
import { WorldElevator } from './WorldElevator';
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { fillTemplate } from '../../labels';
import { useComputed } from '../../compute/useComputed';
import { viewportBandOf } from '../../compute/tasks/placement/request';
import { placementReqOf } from './placementRequest';
import { useWorldChanges } from './worldChanges';
import { useContainerSize } from '../../environment';
import { cssVar, useThemeColors } from '../../scene/themeColors';
import { EdgesCapped } from '../../surface/CapNote';
import { LayingOut } from '../../surface/LayingOut';
import { ScaleFoot } from '../../surface/ScaleFoot';
import type { SceneProps } from '../../surface/registry';
import { codeCompareOf, paintDiffEntries, type CompareView } from '../../surface/compareModel';
import type { DiffKind } from '../../compute/compare';
import { showsTowers } from '../../surface/useShowInTower';
import { TYPE } from '../../surface/ui/type';
import { onePaneStage } from '../../layout';
import { codePaneWidth, maxCodePaneWidth, MIN_CODE_PANE_WIDTH, recordsForCode, targetForMark } from '../overlay/CodeDock';
import { diagramIdOf, type DiagramId } from '../../surface/diagrams/catalog';
import { fileRefOf } from '../../surface/stations';
import { C4_NEXT, DiagramPicker } from './DiagramPicker';
import { DiagramInspector } from './DiagramView';
import { numberedSitesOf } from '../drill/codeText';
import { diagramKey, placeDiagram, type DiagramScene } from './diagramPlacement';
import { CodePaneSplitter } from './CodePaneSplitter';
import { ColourLegend } from './ColourLegend';
import { SystemVisibility, useSystemVisibility } from './SystemVisibility';
import { LevelRail, useLevelRail } from './LevelRail';
import { depthCrumbs } from '../../surface/DepthTrail';
import { diagramToMermaid } from '../../surface/diagrams/model';
import { levelSceneTrace, levelTag } from '../../surface/levelDiagnostics';
import { useBuildingHeight } from '../../surface/useBuildingHeight';
import { PanelChevron } from '../../surface/ui/PanelChevron';
import { CODE_BAR_PX } from '../overlay/CodeTrail';
import { useStageWiring } from '../overlay/useStageWiring';
import type { StageRenderer } from '../renderer';
import { legendTypesOf } from '../rig/stageLegend';
import { Stage } from '../Stage';
import { ZOOM_BANDS, type ZoomBand } from '@builderforce/stage3d/kit';
import { useStageRenderer } from '../stageHooks';
import { StageBusContext, stageBus } from '../anchor/stageBus';
import type { PlacementCamera } from '../types';
import { StageFactoryContext } from './StageFactoryContext';
import { StagePins } from './StagePins';
import { useDrillIdentity } from './useDrillIdentity';
import { useHeldFrame } from './useHeldFrame';
import { useSideMask } from './useSideMask';
import { holdsForNestBasis, useNestBasis } from './useNestBasis';
import { useStageStrings } from './stageStrings';
import type { CodeFile, HierarchyView } from '../../surface/codeHierarchy';
import { SurfaceErrorBoundary } from '../../surface/SurfaceErrorBoundary';
import { useRenderTrace } from '../../renderTrace';

/** What the host threads to the code pane (PRD 43 Part C): its visibility, and the actions another slice wires. */
export interface StageCodeProps {
    /** The pane is shown (`usePanelVisibility`'s `code` slot; default true). */
    codeShown?: boolean | undefined;
    onToggleCode?: (() => void) | undefined;
    /** Simulate / Restructure a symbol by ref; the lens row and the outline action are hidden while absent. */
    onSimulate?: ((ref: string) => void) | undefined;
    onRestructure?: ((ref: string) => void) | undefined;
    /** The restructure's file read is in flight: the card's Restructure is disabled meanwhile. */
    restructureLoading?: boolean | undefined;
    lines?: ReactNode;
    hierarchy?: HierarchyView | undefined;
    onHierarchy?: ((view: HierarchyView) => void) | undefined;
    codeFiles?: ReadonlyMap<string, CodeFile> | undefined;
    codeRef?: string | null | undefined;
    onCodeRef?: ((ref: string | null) => void) | undefined;
}

/** The open comparison, if any (PRD 43 C5): the side on show, what it lacks, how it differs. The graph the host hands in is already the union. */
export interface StageCompareProps {
    compare?: CompareView | null | undefined;
    /** What the open Changes sheet paints (`ChangesSurface.paint`): edited shapes by diff kind. It rides the comparison's diff seam; an open comparison's own diff wins. */
    changesPaint?: ReadonlyMap<string, DiffKind> | null | undefined;
}

/** The ONE 3D / Flat switch's state (PRD 43 C4), owned by the view: flat = tilt 0 on every camera. */
export interface StageFlatProps {
    flat?: boolean | undefined;
}

/** Told whether the stage fell back to the List (no WebGL, a lost context, a render or compute failure): nothing is painted then, so what reads paint must know. */
export interface StageFallenProps {
    onLayoutPending?: ((pending: boolean) => void) | undefined;
    onStageFallen?: ((fallen: boolean) => void) | undefined;
}

export interface StageHostProps extends SceneProps, StageCodeProps, StageCompareProps, StageFlatProps, StageFallenProps {
    /** The placement the active camera row names. */
    camera: PlacementCamera;
    /** The scale sentence (`ScaleLine`), drawn under the Colour-by legend at the bottom-left; the view's chrome hands it in. */
    scale?: ReactNode;
    tools?: ReactNode;
    journey?: ReactNode;
    notice?: ReactNode;
    /** The DOM camera shown when the stage cannot draw (no WebGL, a lost context). */
    fallback: ComponentType<SceneProps>;
}

// Exactly its scene box (the layout gives that box its minimum, `sceneMinHeight`): a floor here made the stage taller
// than the box, so a fill camera scrolled inside it and drew only the strip on screen.
const BOX = { position: 'relative', width: '100%', height: '100%' } as const;
const UNMEASURED = { width: 960, height: 600 } as const;

function StageFallback({ fallback: Fallback, ...p }: StageHostProps) {
    const [diagram, setDiagram] = useState<DiagramId | null>(null);
    const { graph, surface } = p;
    const frame = surface.drill.stack.at(-1);
    const scope = p.codeRef ?? (frame?.level !== 'package' ? frame?.ref : undefined) ?? p.selected ?? surface.station?.refs[0] ?? null;
    const symbols = surface.drill.symbols;
    const load = surface.drill.loadFileSymbols;
    useEffect(() => {
        if (diagram && scope) load?.(fileRefOf(scope));
    }, [diagram, scope, load]);
    const records = useMemo(() => diagram ? recordsForCode(graph, { symbols }) : [], [diagram, graph, symbols]);
    return <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {p.tools}
        <DiagramPicker active={diagram} onPick={setDiagram} graph={graph} records={records} scope={scope}
            stations={surface.stations.stations} labels={p.labels} onCamera={p.onCamera} cameras={p.cameras} readSource={surface.readSource} agentRuns={p.agentRuns}
            onLoadSymbols={load} onOpen={(ref) => {
                const target = targetForMark(ref, ref, records);
                if (target) p.onOpenSource?.({ path: target.path, startLine: target.startLine, endLine: target.startLine });
            }} />
        {!diagram && <div style={{ flex: 1, minHeight: 0, overflow: 'auto', position: 'relative' }}>
            <Fallback {...p} /><ScaleFoot>{p.scale}</ScaleFoot>{p.notice}
        </div>}
        {p.journey}
    </div>;
}

export default function StageHost({ fallback: Fallback, onStageFallen, ...p }: StageHostProps) {
    const factory = useContext(StageFactoryContext);
    const renderer = useStageRenderer(factory);
    const trace = useRenderTrace();
    const [failedAt, setFailedAt] = useState<string | null>(null);
    const location = `${p.graph.scope.rootId}|${p.camera}|${p.surface.drill.stack.map((f) => f.ref).join(' > ')}`;
    useEffect(() => { setFailedAt((failed) => failed === location ? failed : null); }, [location]);
    const onLost = useCallback(() => {
        trace('WebGL context recovery timed out', location, new Error('WebGL context unavailable'));
        setFailedAt(location);
    }, [trace, location]);
    const onRenderError = useCallback((error: Error) => { trace('frame failed', location, error); setFailedAt(location); }, [trace, location]);
    useEffect(() => {
        if (renderer === false) trace('webgl unavailable', location);
        else if (renderer) trace('renderer', `${location} renderer=${renderer.kind}`);
    }, [trace, renderer, location]);
    const fallback = <StageFallback key={p.graph.scope.rootId} {...p} fallback={Fallback} />;
    const fallen = renderer === false || failedAt === location;
    useEffect(() => {
        onStageFallen?.(fallen);
        return () => onStageFallen?.(false);
    }, [onStageFallen, fallen]);
    if (fallen) return fallback;
    if (!renderer) return <div style={{ ...BOX, display: 'flex', flexDirection: 'column' }} data-stage-host>
        {p.tools}<div style={{ flex: 1, minHeight: 0, position: 'relative' }}><LayingOut labels={p.labels} />{p.notice}</div>{p.journey}
    </div>;
    return (
        <SurfaceErrorBoundary labels={p.labels} resetKey={location} fallback={fallback}
            onError={(error, info) => { trace('stage failed', `${location}${info.componentStack ?? ''}`, error); setFailedAt(location); }}>
            <StageBody {...p} renderer={renderer} onLost={onLost} onRenderError={onRenderError} onComputeError={() => setFailedAt(location)} />
        </SurfaceErrorBoundary>
    );
}

/** The Map's ladder: system, class, method, code (drill depth 0..3). Going in stays with the wheel, double-click and Enter. */
const MAP_BANDS: readonly ZoomBand[] = ZOOM_BANDS.map((b) => b.band);

function StageBody({ renderer, onLost, onRenderError, onComputeError, camera, scale, codeShown, onToggleCode, onSimulate, onRestructure, restructureLoading, compare, changesPaint, flat = false, tools, journey, notice, ...p }: Omit<StageHostProps, 'fallback'> & { renderer: StageRenderer; onLost(): void; onRenderError(error: Error): void; onComputeError(): void }) {
    const box = useRef<HTMLDivElement>(null);
    const picture = useRef<HTMLDivElement>(null);
    const codePaneId = useId();
    const [preferredCodeWidth, setPreferredCodeWidth] = useState<number>();
    const [diagramPick, setDiagramPick] = useState<{ root: string; camera: PlacementCamera; id: DiagramId } | null>(null);
    const [diagramScene, setDiagramScene] = useState<DiagramScene | null>(null);
    const [diagramSelection, setDiagramSelection] = useState<string | null>(null);
    const activateDiagram = useRef<((ref: string) => void) | null>(null);
    // Before the box is measured (and where nothing measures it: jsdom) the stage is laid out for a standard box.
    const measured = useContainerSize(box);
    const pictureSize = useContainerSize(picture);
    const boxWidth = measured.width || UNMEASURED.width, boxHeight = measured.height || UNMEASURED.height;
    const colors = useThemeColors(box.current);
    const { graph, surface, labels, codeRef, codeFiles } = p;
    const activeDiagram = diagramPick?.root === graph.scope.rootId && diagramPick.camera === camera ? diagramPick.id
        : camera === 'sequence' ? 'sequenceDiagram' : null;
    const activeFrame = surface.drill.stack.at(-1);
    const graphScope = activeFrame?.level === 'class' || activeFrame?.level === 'function' ? activeFrame.ref : null;
    const activeFile = surface.station?.refs[0];
    const selectedCode = codeRef ?? p.selected;
    const diagramScope = graphScope && (!selectedCode || fileRefOf(selectedCode) !== fileRefOf(graphScope))
        ? graphScope : selectedCode ?? graphScope ?? (activeFile && codeFiles?.get(activeFile)?.isCode ? activeFile : null);
    const loadedSymbols = surface.drill.symbols;
    const loadDiagramSymbols = surface.drill.loadFileSymbols;
    useEffect(() => {
        if ((activeDiagram || camera === 'graph' || camera === 'sequence') && diagramScope) loadDiagramSymbols?.(fileRefOf(diagramScope));
    }, [activeDiagram, camera, diagramScope, loadDiagramSymbols]);
    const diagramRecords = useMemo(() => activeDiagram ? recordsForCode(graph, { symbols: loadedSymbols }) : [], [activeDiagram, graph, loadedSymbols]);
    // The box's band, not the map's: opening the code pane does not lay the map out again.
    const band = viewportBandOf(boxWidth);
    const strings = useStageStrings(labels);

    // The MarkSet is built once per graph: a comparison hands the union graph for its whole run, and a commit's changed set is paint, never an input here.
    const markResult = useComputed('markSet', { graph, strings }, [graph, strings], null, { keep: false });
    const marks = markResult.value;
    const generation = marks?.generation ?? 0;
    const codeCompare = useMemo(() => codeCompareOf(compare), [compare]);
    const wiring = useStageWiring(p, renderer, marks, boxWidth, {
        shown: codeShown, onToggleCode, onSimulate, onRestructure, restructureLoading, compare: codeCompare, sequence: camera === 'sequence', factsGraph: compare?.sideGraph,
        lines: p.lines, hierarchy: p.hierarchy, onHierarchy: p.onHierarchy, codeFiles: p.codeFiles, codeRef: p.codeRef, onCodeRef: p.onCodeRef,
    });
    const drilled = !!surface.drill.view;
    // The map's own box is measured below the toolbar and above the journey.
    const code = wiring.code;
    const world = useContext(WorldGraphContext);
    const split = code.split && !world?.editor;
    const codeWidth = split ? codePaneWidth(boxWidth, preferredCodeWidth) : 0;
    const showCodeHalf = code.visible && !split && !world?.editor;
    const barPx = code.reading && !showCodeHalf ? CODE_BAR_PX : 0;
    const width = Math.max(1, boxWidth - codeWidth), height = Math.max(1, (pictureSize.height || boxHeight) - barPx);

    // Paint: the lens, the overlay, the question (+ its family) and what it lights; Show in towers' roles while a tower
    // picture is on show (the 3D scene, or the Map tilted).
    const bindings = surface.overlay.bindings;
    const lit = useMemo(() => (!drilled && surface.lit ? [...surface.lit] : null), [drilled, surface.lit]);
    const towers = showsTowers(isWorldCamera(camera) ? 'transit' : camera === '3d' ? '3d' : 'graph', surface.towers);
    const highlight = towers ? surface.highlight : null;
    const roles = useMemo(() => (highlight ? [...highlight.roles] : null), [highlight]);
    // Compare: how each ref differs on the side shown (a diff tone over the slot's own); a station mark is painted by its id.
    const stations = surface.stations;
    const visibility = useSystemVisibility(graph.scope.rootId, stations.stations, surface.lines?.systems, labels.surface.systems.loose);
    // The working changes' counts (building captions, the elevator's ±N) and who stands at each file (its agent dots).
    const { hiddenStations } = visibility, buildingHeight = useBuildingHeight(), worldChanges = useWorldChanges(), changeCounts = worldChanges.counts;
    const diagramStations = useMemo(() => {
        const hidden = new Set(hiddenStations);
        return stations.stations.filter((station) => !hidden.has(station.id));
    }, [stations.stations, hiddenStations]);
    // ONE paint rule: an open comparison's diff wins; otherwise the Changes sheet's edited shapes ride the same diff seam (no second paint path).
    const diffMap = compare?.diff.size ? compare.diff : changesPaint?.size ? changesPaint : null;
    const diff = useMemo(() => (diffMap ? paintDiffEntries(diffMap, stations) : null), [diffMap, stations]);
    const paint = useComputed('markPaint', {
        graph, generation, lensId: p.lens.id, questionId: surface.question, overlay: bindings, lit, roles, family: surface.family, diff,
    }, [graph, generation, p.lens.id, surface.question, bindings, lit, roles, surface.family, diff], null, { enabled: !!marks }).value;

    // The World placement supplies drill and unfold state, including while another camera is showing.
    const channels = useMemo(() => ({ size: bindings.size, width: bindings.width }), [bindings.size, bindings.width]);
    const isMap = isWorldCamera(camera) || camera === '3d';
    const mapCamera = camera === '3d' ? '3d' : 'world';
    const lineId = surface.line?.id ?? null;
    // The Sequence's band is the semantic zoom's (its participants' size, or the band control that flies to it): one state, not two.
    const seqBand = wiring.zoom.sequenceLod;
    const lod = camera === 'sequence' ? seqBand : 0;
    // Flow and Sequence follow the selected line; at code depth the Sequence draws the open method's calls (`PlacementReq.method`);
    // Flow follows the drilled level (system, component, class).
    const walks = camera === 'sequence' || camera === 'flow';
    const pathId = walks || camera === 'graph' ? (diagramScope ? `node:${diagramScope}` : walks ? lineId : null) : null;
    const method = camera === 'sequence'
        ? wiring.method ?? (diagramScope && numberedSitesOf(diagramScope, loadedSymbols).length ? diagramScope : null) : null;
    const otherDrill = camera === 'flow' ? wiring.map.drill : null;
    const symbols = wiring.map.symbols;
    // The Sequence draws a method's calls (no bands): the zoom gates on the same condition the request does.
    const { setMethodOpen, zoomToBand } = wiring.zoom;
    const methodOpen = camera === 'sequence' && !!method;
    useEffect(() => { setMethodOpen(methodOpen); }, [setMethodOpen, methodOpen]);
    // The tilt the worker bakes in: Flat is 0 on every placement; 3D is the Map's full tower, the orbit's, else the placement's resting tilt.
    const mapDepth = flat ? 0 : 1;
    const place = (cam: PlacementCamera, depth: number | undefined, drill: string | null, l: number, path: string | null, m: string | null = null) =>
        placementReqOf({ graph, generation, viewportBand: band, channels, symbols, hiddenStations, height: buildingHeight, changes: changeCounts }, cam, depth, drill, l, path, m);
    const mapResult = useComputed('placement', place(mapCamera, mapDepth, wiring.map.drill, 0, null), [graph, generation, band, channels, mapCamera, wiring.map.drill, symbols, mapDepth, hiddenStations, buildingHeight, changeCounts], null, { enabled: !!marks, scope: [generation, mapCamera, wiring.map.drill] });
    const map = mapResult.value;
    const other = isMap ? 'graph' : camera;
    // The zoom's nesting survives a rebuilt world: its entries are re-derived from the ancestor levels' placements of the new generation.
    const nestBasis = useNestBasis(marks, surface.drill.stack, isMap && wiring.zoom.nests, (d) => place(mapCamera, mapDepth, d, 0, null), [graph, generation, band, channels, mapCamera, symbols, mapDepth, hiddenStations, buildingHeight, changeCounts]);
    const setBasis = wiring.zoom.setBasis;
    useEffect(() => { setBasis(nestBasis.basis); }, [setBasis, nestBasis.basis]);
    const otherDepth = flat ? 0 : undefined;
    const otherSymbols = otherDrill || other === 'sequence' || other === 'graph' && pathId ? symbols : null;
    const otherResult = useComputed('placement', place(other, otherDepth, otherDrill, lod, pathId, method), [graph, generation, band, channels, other, lod, pathId, otherSymbols, otherDepth, otherDrill, method], null, { enabled: !!marks && !isMap, scope: [generation, other, otherDrill, pathId] });
    const otherPlacement = otherResult.value;
    // Before / After: the same placement with the slots the side lacks shrunk onto their anchor (the tween moves them).
    const placement = useSideMask(isMap ? wiring.patchMap(map) : otherPlacement, marks, compare);
    // A zoom-entered level whose entry went stale with the rebuilt world waits for the placements it re-nests from (not when they failed: nothing is coming).
    const choose = world?.choose;
    useEffect(() => { if (wiring.cardSelection) choose?.('selected'); }, [wiring.cardSelection, choose]);
    const nesting = isMap && !!map && holdsForNestBasis(nestBasis.pending, nestBasis.basis, wiring.zoom.awaitsBasis(map));
    const ready = !!marks && !!placement && placement.generation === marks.generation && !nesting;
    useEffect(() => { p.onLayoutPending?.(!ready); return () => p.onLayoutPending?.(false); }, [ready, p.onLayoutPending]);
    // The last ready frame bridges a regeneration of the SAME root, camera and drill depth (a live or growth repaint, a re-anchor);
    // any navigation (another root, camera or level) drops it. The Stage itself stays mounted on the MarkSet, as before.
    const drillIdentity = useDrillIdentity(surface.drill.stack, surface.drill.reanchored.moves);
    const frame = useHeldFrame(`${graph.scope.rootId}|${camera}|${drillIdentity}`, ready ? { marks, paint, placement } : null);
    const shownMarks = frame?.marks ?? marks;
    const notation = activeDiagram && diagramScene?.id === activeDiagram ? diagramScene : null;
    const diagramVisible = activeDiagram && (activeDiagram !== 'sequenceDiagram' && activeDiagram !== 'msc' || notation) ? activeDiagram : null;
    const notationFrame = useMemo(() => notation ? placeDiagram(notation, labels, -generation - 1) : null, [notation, labels, generation]);
    const stageMarks = notationFrame?.marks ?? shownMarks;
    const notationNode = notation?.model.nodes.find((node) => diagramKey(node.id) === diagramSelection);
    useEffect(() => { if (diagramSelection) choose?.('selected'); }, [diagramSelection, choose]);
    const diagramInspector = notationNode && <DiagramInspector node={notationNode} labels={labels} onOpen={(ref) => activateDiagram.current?.(ref)} onClose={() => setDiagramSelection(null)} />;
    const pickNotation = (key: string, open = false) => {
        setDiagramSelection(key);
        const node = notation?.model.nodes.find((candidate) => diagramKey(candidate.id) === key);
        if (notation && node?.ref && (open || C4_NEXT[notation.id])) activateDiagram.current?.(node.ref);
    };
    const computeFailed = markResult.failed || (isMap ? mapResult.failed : otherResult.failed);
    useEffect(() => { if (computeFailed) onComputeError(); }, [computeFailed, onComputeError]);
    const trace = useRenderTrace();
    useEffect(() => {
        if (!frame) return;
        const { placement: placed } = frame;
        const lv = placed.level;
        trace('placement ready', `camera=${camera} level=${drillIdentity} generation=${placed.generation} size=${width}x${height} marks=${placed.a11y.length} bounds=${placed.bounds.min.join(',')} to ${placed.bounds.max.join(',')}${levelTag(lv)}`);
        // The level scene's own report (`levelDiagnostics.ts`): joins the copied report through the render trace.
        if (lv && codeFiles) trace('level scene', levelSceneTrace({ camera, flat, level: lv, stack: surface.drill.stack, rootTitle: p.rootTitle, files: codeFiles, stations: surface.stations.stations.length, symbols: surface.drill.symbols }));
    }, [trace, camera, drillIdentity, frame?.placement, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

    // The selection: the stage's own (a mark picked here), else the surface's (a search hit, the List).
    const fileSlot = p.codeRef && frame ? frame.marks.keys.indexOf(`node:${p.codeRef}`) : -1;
    const fileOnStage = fileSlot >= 0 && (frame?.placement.scale[fileSlot] ?? 0) > 0;
    const stationOnStage = surface.station && frame ? frame.marks.keys.indexOf(`st:${surface.station.id}`) : -1;
    const selected = p.codeRef && fileOnStage ? `node:${p.codeRef}`
        : p.codeRef && stationOnStage >= 0 && (frame?.placement.scale[stationOnStage] ?? 0) > 0 ? `st:${surface.station!.id}`
        : wiring.selected ?? (p.selected && p.selected !== wiring.dismissed ? `node:${p.selected}` : null);
    const bus = useMemo(() => stageBus(renderer), [renderer]);

    const zoom = labels.surface.zoom;
    const nav = useMemo(() => ({ nav: labels.surface.nav, zoomIn: labels.zoomIn, zoomOut: labels.zoomOut, zoomReset: labels.zoomReset }), [labels]);
    const drill = surface.drill;
    const levelNote = !isMap ? null
        : drill.notice ? fillTemplate(labels.surface.map.drillReset, { name: drill.notice }) : drill.view?.noSymbols ? labels.surface.map.noSymbolsNote : null;
    const sc = labels.surface.code;
    const caption = ready ? placement.caption : null;
    // The rail uses the World drill stack or the Sequence detail band.
    const narrowStage = onePaneStage(boxWidth);
    const sequenceRail = camera === 'sequence';
    const picked = wiring.map.stationOfKey(selected);
    const crumbs = depthCrumbs(drill.stack, null, labels.surface.depth);
    const rail = useLevelRail({
        zoom, sequence: sequenceRail, architecture: !sequenceRail && !isWorldCamera(camera), band: sequenceRail ? seqBand : MAP_BANDS.indexOf(wiring.zoom.band), linePicked: !!wiring.zoom.code && !!selected,
        rung: sequenceRail ? undefined : wiring.zoom.rung,
        toBand: sequenceRail ? zoomToBand : wiring.toRung,
        into: picked && drill.canEnter(picked.id).can ? picked.name : selected ? drill.frameOf(selected)?.name ?? null : null,
        // The next zoom out lands in the drilled level (from the code), else in the level above it.
        backTo: sequenceRail ? null : (wiring.zoom.code ? crumbs.at(-1) : crumbs.at(-2))?.name ?? null, selected,
    });
    // In the world shell the breadcrumbs, the diagram chip and the elevator are the shell's (one floor UI, not two).
    const publishScene = world?.publishScene;
    const crumbKey = crumbs.map((c) => c.depth + ':' + c.name).join('|');
    const diagramName = diagramVisible ? sc[diagramVisible] : null;
    const pickDiagram = useRef<(id: DiagramId) => void>(() => undefined);
    pickDiagram.current = (id) => { setDiagramSelection(null); setDiagramPick({ root: graph.scope.rootId, camera, id }); };
    const hasCode = !!code.show || code.visible;
    useEffect(() => {
        const model = notation?.model;
        publishScene?.({ crumbs, climb: (depth) => drill.climb(depth), diagram: diagramName ? { name: diagramName, mermaid: () => (model ? diagramToMermaid(model) : ''), close: () => setDiagramPick(null) } : null,
            showDiagram: (id) => { const diagram = diagramIdOf(id); if (diagram) pickDiagram.current(diagram); return !!diagram; }, code: hasCode });
    }, [publishScene, crumbKey, diagramName, notation, hasCode]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => publishScene?.(null), [publishScene]);
    const { wheelStep } = wiring, noteStep = rail.noteStep;
    const onWheelStep = useCallback((dir: 1 | -1) => { noteStep(dir); wheelStep(dir); }, [noteStep, wheelStep]);

    // Esc clears the pick, else goes out, from anywhere over a shown map (not while typing, in a dialog, or when a pane already took it).
    const onEscape = useCallback(() => {
        if (!diagramVisible) { wiring.onEscape(); return; }
        if (diagramSelection) setDiagramSelection(null);
        else setDiagramPick(null);
    }, [diagramVisible, diagramSelection, wiring.onEscape]);
    useEffect(() => {
        const el = box.current;
        if (!el) return undefined;
        const key = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            // A key dispatched on the document / window itself has no `closest` (the target is not an Element).
            if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
            if (!el.isConnected || el.closest('[hidden], [aria-hidden="true"]')) return;
            e.preventDefault();
            onEscape();
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [onEscape]);

    return (
        <div ref={box} style={{ ...BOX, display: 'grid', gridTemplateColumns: split ? `${codeWidth}px minmax(0, 1fr)` : 'minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' }} data-stage-host data-stage-camera={camera}>
            {split && (
                <div id={codePaneId} data-code-split style={{ position: 'relative', minHeight: 0, minWidth: 0 }}>
                    {code.pane}
                    <CodePaneSplitter controls={codePaneId} label={labels.surface.code.dockAria}
                        width={codeWidth} min={MIN_CODE_PANE_WIDTH} max={maxCodePaneWidth(boxWidth)}
                        onResize={setPreferredCodeWidth} />
                </div>
            )}
            {code.show && (
                <PanelChevron action="dock-show" open={false} label={sc.dockShow} onClick={code.show}
                    style={{ position: 'absolute', zIndex: 3, insetBlockStart: '50%', insetInlineStart: 0, transform: 'translateY(-50%)', borderRadius: '0 4px 4px 0' }} />
            )}
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
            {tools}
            {!showCodeHalf && <DiagramPicker active={activeDiagram} onPick={(id) => {
                setDiagramSelection(null);
                setDiagramPick(id ? { root: graph.scope.rootId, camera, id } : null);
            }} graph={graph} records={diagramRecords} scope={diagramScope} stations={diagramStations} labels={labels} onScene={setDiagramScene} activationRef={activateDiagram}
                mode={p.mode} agentRuns={p.agentRuns} readSource={surface.readSource}
                onCamera={p.onCamera} cameras={p.cameras} onLoadSymbols={loadDiagramSymbols} onOpen={(ref) => {
                    const file = fileRefOf(ref);
                    if (file !== ref) wiring.openDefinition(ref);
                    else if (codeFiles?.has(file)) wiring.openFile(file);
                }} />}
            <div ref={picture} style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'auto' }}>
            {!!barPx && <div style={{ position: 'absolute', top: 0, insetInline: 0 }}>{code.bar}</div>}
            <div data-map-pane data-diagram-pane={diagramVisible ?? undefined} style={{ position: 'absolute', top: barPx, insetInlineStart: 0, width, height, ...(showCodeHalf ? { visibility: 'hidden', pointerEvents: 'none' } : null) }}>
                {!diagramVisible && levelNote && <p data-level-note style={{ position: 'absolute', zIndex: 1, insetBlockEnd: 74, insetInlineStart: 10, maxWidth: 'calc(100% - 80px)', margin: 0, padding: '2px 8px', borderRadius: 6, background: cssVar('panel'), ...TYPE.bodyMuted }}>{levelNote}</p>}
                {!diagramVisible && !world && <LevelRail zoom={zoom} rail={rail} narrow={narrowStage} filters={frame?.placement.worldFloors && drill.selectFloor
                    ? <WorldElevator elevator={frame.placement.worldFloors} zoom={zoom} narrow={narrowStage} onFloor={drill.selectFloor} />
                    : isMap && !wiring.map.drill ? <SystemVisibility label={labels.surface.code.architecture} {...visibility} /> : undefined} />
                }
                {!diagramVisible && world?.elevator && frame?.placement.worldFloors && drill.selectFloor && createPortal(
                    <WorldElevator elevator={frame.placement.worldFloors} zoom={zoom} narrow={narrowStage} onFloor={drill.selectFloor} onLeave={() => drill.climb(0)} leaveLabel={world.copy.backToCity}
                        {...(worldChanges.elevator ? { activity: worldChanges.elevator } : {})} />, world.elevator)}
                {!diagramVisible && ready && <ColourLegend labels={labels} surface={surface} types={legendTypesOf(shownMarks?.type)} comparing={!!compare} narrow={narrowStage} scale={scale} />}
                {stageMarks && (
                    <Stage
                        renderer={renderer} marks={stageMarks} paint={notationFrame?.paint ?? frame?.paint ?? paint} placement={notationFrame?.placement ?? frame?.placement ?? null} colors={colors}
                        width={width} height={height} reducedMotion={p.reducedMotion} selected={diagramVisible ? diagramSelection : selected}
                        onSelect={diagramVisible ? pickNotation : wiring.onSelect} onDrill={diagramVisible ? (key) => pickNotation(key, true) : wiring.onDrill}
                        nav={nav} description={diagramVisible ? sc[diagramVisible] : labels.regionLabel}
                        onOut={onEscape} onClear={diagramVisible ? () => setDiagramSelection(null) : wiring.clearSelection}
                        {...(!diagramVisible && isMap ? { tilt: flat ? 0 : 1, onWheelStep } : {})} flat={flat} onContextLost={onLost} onRenderError={onRenderError}
                    />
                )}
                {notation && notation.model.nodes.length === 0 && <p role="status" style={{ position: 'absolute', top: 8, left: 12, ...TYPE.body }}>{sc.diagramNoData}</p>}
                {diagramInspector && (world ? world.open && world.tab === 'selected' && world.panel && createPortal(diagramInspector, world.panel)
                    : <div style={{ position: 'absolute', zIndex: 2, top: 12, right: 12, width: 'min(280px, 75%)', maxHeight: '65%', overflow: 'auto', background: cssVar('panel'), border: `1px solid ${cssVar('border')}`, borderRadius: 6 }}>{diagramInspector}</div>)}
                {!diagramVisible && !ready && <LayingOut labels={labels} corner={!!frame} />}
                {!diagramVisible && ready && (world ? world.panel && world.tab === 'selected' && !p.selected
                    && createPortal(wiring.cardSelection ? wiring.card : <p>{world.copy.emptySelected}</p>, world.panel) : wiring.card)}
                {!diagramVisible && ready && isMap && !drilled && (
                    <StageBusContext.Provider value={bus}>
                        <StagePins pins={surface.pins} stations={surface.stations.byId} labels={labels} onActivate={wiring.onSelect} />
                    </StageBusContext.Provider>
                )}
                {!diagramVisible && drill.loading && isMap && <LayingOut labels={labels} corner />}
                {!diagramVisible && <EdgesCapped caption={caption} labels={labels} text={isMap ? labels.surface.scene.stationsCapped : undefined} />}
                {notice}
                {!diagramVisible && renderer.kind === 'webgl' && <StageBusContext.Provider value={bus}>{journey}</StageBusContext.Provider>}
            </div>
            {world?.editor && code.pane != null && createPortal(code.pane, world.editor)}
            {showCodeHalf && (
                <div data-code-narrow style={{ position: 'absolute', inset: 0, background: cssVar('bg') }}>{code.pane}</div>
            )}
            </div>
            {renderer.kind !== 'webgl' && journey}
            </div>
        </div>
    );
}
