/**
 * The surface's state and its derivations: the stations and lines folded from the graph on
 * screen, the overlay bindings, the question, and the line / station / step the person is on.
 * Everything derived is a pure function in this folder; this hook only holds the choices and
 * memoizes the readings, so a host with no entry points simply gets no lines.
 */

import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import type { Finding, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { fixFlowReducer, initialFlow, type FixFlowAction, type FixFlowState } from './fix/fixFlow';
import type { Line, LinesModel } from './lines';
import { dataCoverage, type DataCoverage } from './dataCoverage';
import { makeOverlay, PRESETS, presetOf, setChannel, type Bindings, type ChannelId, type MetricId, type OverlayModel, type PresetId } from './overlays';
import { EMPTY_PATH, pathOfLine, type PathModel } from './path';
import { litStations, type QuestionContext, type QuestionId } from './questions';
import { changedRefs, stationOfRef, type Station, type StationModel } from './stations';
import { EMPTY_GRAPH } from '../emptyGraph';
import { useComputed } from '../compute/useComputed';
import type { SurfaceResult } from '../compute/kinds';
import { isSmall } from '../compute/size';
import { isCommunityKey } from '../placement';
import { useDrill, type DrillModel, type SymbolLoader } from './transit/useDrill';
import type { EditorView, SourceReader, SourceReaderAt } from '../types';
import { stationTypes } from './transit/stationType';
import type { MarkType } from '../shapes';
import type { TowerHighlight } from './towerHighlight';

export interface Pin { stationId: string; count: number }

/** Whether the stations (and the lines over them) are folded: still computing, ready, or the fold threw (its error is in the render trace). */
export type StationsStatus = 'computing' | 'ready' | 'failed';

export interface SurfaceModel {
    stations: StationModel;
    stationsStatus: StationsStatus;
    /** Each station's mark type (`transit/stationType.ts`), read ONCE here: the Map draws it and the legend lists it. */
    types: ReadonlyMap<string, MarkType>;
    lines: LinesModel;
    /** Where the map's files came from and which per-file data the graph carries (`dataCoverage`): the reasons behind "Not set up". Null with no graph. */
    coverage: DataCoverage | null;
    overlay: OverlayModel;
    /** The map's drill: package, class and function levels below the world map. */
    drill: DrillModel;
    /** Reads some lines of a file of the root on show (the code band, PRD 43 B1a rule 9); absent on a host without file contents. */
    readSource?: SourceReader | undefined;
    /** Reads some lines of a file as it was at a commit (PRD 43 C8); absent ⇒ the code pane shows today's file and says the old one is not available. */
    readSourceAt?: SourceReaderAt | undefined;
    /** What the host's editor shows (the code band follows it while Follow is on); absent ⇒ only the pane's own scroll is followed. */
    editorView?: EditorView | null | undefined;
    preset: PresetId | 'custom';
    question: QuestionId;
    /** The pattern family the patterns question is narrowed to ("Behavioural only"); null = every family. */
    family: string | null;
    /** The line the path strip and the line list show: the chosen one, else the first. */
    line: Line | null;
    /** True once the person picked a line (the scope's NAME in the chrome follows an explicit pick; the Act scope follows the drawn line). */
    lineChosen: boolean;
    station: Station | null;
    step: number;
    path: PathModel;
    /** Stations that answer the question; null = every station. */
    lit: Set<string> | null;
    context: QuestionContext;
    pins: Pin[];
    /** The stations the Act panel is scoped to; null = the whole graph. */
    scope: Set<string> | null;
    /** Refs the path strip was pinned to (a pinpoint), instead of the selected line; null = the line. */
    pinned: readonly string[] | null;
    /** The open drawer (a PANELS id) and the finding Resolve works on. */
    panel: string | null;
    resolving: Finding | null;
    /** The refs that changed (against the baseline, plus the picked commit's): "What changed?" reads their co-change partners. */
    changedFiles?: readonly string[];
    /** The anti-pattern lit in the Tower (offenders, partners, the rest dimmed); null = none. */
    highlight: TowerHighlight | null;
    setHighlight(h: TowerHighlight | null): void;
    /** The Map camera's look: false = the flat map, true = towers and pipes (2.5D). One layout serves both. */
    towers: boolean;
    setTowers(on: boolean): void;
    /** The staged fix flow of every finding worked on, by finding id: closing the drawer keeps an applied fix's Undo. */
    fixFlows: Readonly<Record<string, FixFlowState>>;
    dispatchFix(findingId: string, action: FixFlowAction): void;
    setPreset(id: PresetId): void;
    setChannel(channel: ChannelId, metric: MetricId): void;
    setPins(on: boolean): void;
    /** Asking any question other than patterns drops the family filter. */
    setQuestion(id: QuestionId): void;
    /** Narrows the patterns question to one family (null clears it). */
    setFamily(family: string | null): void;
    selectLine(id: string | null): void;
    selectStation(id: string | null): void;
    setStep(n: number): void;
    pinPath(refs: readonly string[] | null): void;
    openPanel(id: string | null): void;
    /** Opens the Resolve drawer on a finding (null closes it). */
    resolve(finding: Finding | null): void;
}

export interface SurfaceOptions {
    worldCamera?: boolean;
    /** The question to open on (the host's initial lens). Read once, on mount. */
    question?: QuestionId | undefined;
    /** Refs that are searched for or shown: their stations are the lit ones, whatever the question. */
    focus?: readonly string[] | undefined;
    /** Refs a picked commit changed (the time slider); they join the baseline's changed set. */
    changed?: ReadonlySet<string> | undefined;
    /** Reads the definitions of some files, for the map's class and function levels; absent ⇒ those levels show files. */
    symbols?: SymbolLoader | undefined;
    /** Reads some lines of a file, for the map's code band; absent ⇒ the band shows `path:line` and "Open at line". */
    readSource?: SourceReader | undefined;
    /** Reads some lines of a file as it was at a commit, for the code pane's old revision; absent ⇒ not available. */
    readSourceAt?: SourceReaderAt | undefined;
    /** What the host's editor shows (the code band follows it while Follow is on); absent ⇒ only the pane's own scroll is followed. */
    editorView?: EditorView | null | undefined;
    /** The localized name of the top-level config station (`labels.surface.repoConfig`). */
    repoConfigName?: string | undefined;
    /** The localized name of a community with no label (`labels.communityFallback`, `{n}`). */
    communityFallback?: string | undefined;
}

const MAX_PINS = 12;

/** What the surface holds before a graph (or its stations) arrives: no stations, no lines. One constant, so a reference compare stays cheap. */
const EMPTY_SURFACE: SurfaceResult = {
    stations: { stations: [], byId: new Map(), stationOf: new Map() },
    lines: { lines: [], interchanges: new Map(), omitted: 0 },
};

export function useSurface(graph: KnowledgeGraph | null, baseline: KnowledgeGraph | null, opts: SurfaceOptions = {}): SurfaceModel {
    const [bindings, setBindings] = useState<Bindings>(PRESETS.risk);
    const [question, setQuestionId] = useState<QuestionId>(opts.question ?? 'where');
    const [family, setFamilyId] = useState<string | null>(null);
    const [lineId, setLineId] = useState<string | null>(null);
    const [stationId, setStationId] = useState<string | null>(null);
    const [step, setStepIndex] = useState(0);
    const [pinned, setPinned] = useState<readonly string[] | null>(null);
    const [panel, setPanel] = useState<string | null>(null);
    const [resolving, setResolving] = useState<Finding | null>(null);
    const [highlight, setHighlight] = useState<TowerHighlight | null>(null);
    const [towers, setTowers] = useState(false);
    const [fixFlows, dispatchFlows] = useReducer((m: Record<string, FixFlowState>, a: { id: string; action: FixFlowAction }) => ({ ...m, [a.id]: fixFlowReducer(m[a.id] ?? initialFlow(a.id), a.action) }), {});
    const dispatchFix = useCallback((id: string, action: FixFlowAction) => dispatchFlows({ id, action }), []);
    const historyChanged = opts.changed;

    const repoConfigName = opts.repoConfigName;
    const communityFallback = opts.communityFallback;
    // The stations and the lines drawn over them are built in the compute worker (a big graph takes a second or more), in the
    // same render when the graph is small. The previous model stays until the new one lands.
    const changed = useMemo(() => (graph ? [...new Set([...changedRefs(graph, baseline), ...(historyChanged ?? [])])] : []), [graph, baseline, historyChanged]);
    const inline = !graph || isSmall(graph);
    // A fold that throws is reported by `useComputed` (its trace) and surfaces here as `stationsStatus: 'failed'`, so a caller waiting on the stations can say so.
    const folded = useComputed(
        'surface', { graph: graph ?? EMPTY_GRAPH, changed, repoConfigName, communityFallback }, [graph, changed, repoConfigName, communityFallback], EMPTY_SURFACE, { enabled: graph !== null, inline },
    );
    const { stations, lines } = folded.value ?? EMPTY_SURFACE;
    const stationsStatus: StationsStatus = folded.failed ? 'failed' : folded.pending ? 'computing' : 'ready';
    const types = useMemo(() => stationTypes(graph, stations), [graph, stations]);
    const coverage = useMemo(() => (graph ? dataCoverage(graph) : null), [graph]);
    const overlay = useMemo(() => makeOverlay(bindings, stations.stations), [bindings, stations]);
    const drill = useDrill(graph, stations, opts.symbols, opts.worldCamera);

    const chosen = lines.lines.find((l) => l.id === lineId) ?? null;
    const line = chosen ?? lines.lines[0] ?? null;
    // A community id is per build (PRD 38 P1): a `community:` station kept selected across a rebuild must still be the same
    // community (same full label). The label is recorded when the pick first resolves; a renumbered community drops the pick.
    const [picked, setPicked] = useState<{ id: string; path: string } | null>(null);
    const found = stationId ? stations.byId.get(stationId) ?? null : null;
    const foundPath = found ? found.path ?? found.name : null;
    const renumbered = !!found && isCommunityKey(found.id) && picked?.id === found.id && picked.path !== foundPath;
    useEffect(() => {
        if (renumbered) { setStationId(null); setPicked(null); }
        else if (found && foundPath !== null && picked?.id !== found.id) setPicked({ id: found.id, path: foundPath });
    }, [renumbered, found, foundPath, picked]);
    const station = renumbered ? null : found;
    const context = useMemo<QuestionContext>(() => ({ lines, line, selected: station, family }), [lines, line, station, family]);
    const focus = opts.focus;
    const lit = useMemo(() => {
        const shown = new Set((focus ?? []).flatMap((ref) => stationOfRef(stations, ref) ?? []));
        return shown.size > 0 ? shown : litStations(question, stations.stations, context);
    }, [question, stations, context, focus]);
    // A pinned path scans every outline link per hop (over a second on a big graph): the compute worker builds it.
    const pinnedPath = useComputed('path', { graph: graph ?? EMPTY_GRAPH, refs: pinned ?? [], stations }, [pinned, stations, graph], EMPTY_PATH, { enabled: !!pinned && graph !== null, inline }).value ?? EMPTY_PATH;
    const path = useMemo(() => (pinned ? pinnedPath : pathOfLine(line, stations.byId)), [pinned, pinnedPath, line, stations]);

    const pins = useMemo<Pin[]>(() => {
        if (bindings.pins !== 'on') return [];
        const onLine = new Set(line?.stops ?? []);
        return stations.stations
            .filter((s) => s.findingIds.length > 0 && (lit ? lit.has(s.id) : onLine.has(s.id) || s.id === station?.id))
            .sort((a, b) => b.anti - a.anti || b.findingIds.length - a.findingIds.length)
            .slice(0, MAX_PINS)
            .map((s) => ({ stationId: s.id, count: s.findingIds.length }));
    }, [bindings.pins, stations, lit, line, station]);

    // The Act scope follows what is DRAWN: the station, else the drawn path (the line, or a pinned pinpoint), else the whole graph.
    const scope = useMemo(() => (station ? new Set([station.id]) : path.stops.length > 0 ? new Set(path.stops.map((x) => x.id)) : null), [station, path]);

    // A new question or family is a new reading of the Tower: the anti-pattern highlight (and its legend) ends with the old one.
    const setQuestion = useCallback((id: QuestionId) => { setQuestionId(id); setHighlight(null); if (id !== 'patterns') setFamilyId(null); }, []);
    const setFamily = useCallback((f: string | null) => { setFamilyId(f); setHighlight(null); if (f) setQuestionId('patterns'); }, []);
    // A different graph (new load, baseline or Before/After toggle, a re-review reload) is not the one the highlight was made on.
    useEffect(() => setHighlight(null), [graph, baseline]);
    const setStep = useCallback((n: number) => {
        setStepIndex(n);
        const stop = path.stops[n];
        if (stop) { setPicked(null); setStationId(stop.id); }
    }, [path]);
    const selectLine = useCallback((id: string | null) => { setLineId(id); setStationId(null); setStepIndex(0); setPinned(null); }, []);
    const pinPath = useCallback((refs: readonly string[] | null) => { setPinned(refs && refs.length > 0 ? refs : null); setStepIndex(0); }, []);
    const resolve = useCallback((f: Finding | null) => { setResolving(f); setPanel(f ? 'resolve' : null); }, []);
    const selectStation = useCallback((id: string | null) => {
        setPicked(null);
        setStationId(id);
        const at = id ? path.stops.findIndex((s) => s.id === id) : -1;
        if (at >= 0) setStepIndex(at);
    }, [path]);

    return {
        stations, stationsStatus, types, lines, coverage, overlay, drill, readSource: opts.readSource, readSourceAt: opts.readSourceAt, editorView: opts.editorView, preset: presetOf(bindings), question, family, line, lineChosen: chosen !== null, station, step, path, lit,
        context, pins, scope, pinned, panel, resolving, changedFiles: changed, highlight, setHighlight, towers, setTowers, fixFlows, dispatchFix,
        setPreset: (id) => setBindings(PRESETS[id]),
        setChannel: (channel, metric) => setBindings((b) => setChannel(b, channel, metric)),
        setPins: (on) => setBindings((b) => ({ ...b, pins: on ? 'on' : 'off' })),
        setQuestion, setFamily, selectLine, selectStation, setStep, pinPath, openPanel: setPanel, resolve,
    };
}
