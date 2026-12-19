/**
 * The wire between the main thread and the graph compute worker (ONE protocol; the in-process fallback speaks it too).
 *
 * The worker holds graphs RESIDENT: a graph is loaded once (`load-begin`, `load-chunk`*, `load-end`, in slices so no single
 * clone freezes the page) and every task after that names it by {@link GraphId}. A task never ships nodes or edges: it names
 * them by INDEX into the resident arrays (a {@link Refs}), and its answer names them the same way, so the main thread maps
 * the answer back onto ITS OWN objects. Object identity (which `useStableGraph` and the memo chains rely on) is preserved and
 * the reply is a few typed arrays, not a clone of 100,000 edges.
 *
 * Small plain results (stations, lines, insights, mind-map branches) carry only strings and numbers and cross as they are.
 */

import type { Band, Bounds } from '../graph2d/layout2d';
import type { MindMap, MindOptions } from '../map/mindMapModel';
import type { Insights } from '../insights/insightsModel';
import type { AntiPatternGroup } from '../surface/drawers/antiPatternGroups';
import type { LinesModel } from '../surface/lines';
import type { PathModel } from '../surface/path';
import type { Station, StationModel } from '../surface/stations';
import type { EdgeBuffer } from '../scene/buffers';
import type { Layout3D } from '../scene/layout3d';
import type { PartitionCell } from '../graphModel';
import type { EdgePath } from '../graph2d/edgePaths';
import type { WirePlacement } from './placementWire';
import type { MarkPaint, MarkSet } from '../stage/types';
import type { Bindings } from '../surface/overlays';
import type { TowerRole } from '../scene/highlightRoles';
import type { PlacementReq } from './tasks/placement/request';
import type { DiffKind } from './compare/diffGraphs';
import type { SlotIncidentRaw } from './tasks/stageIncident';

/** A graph's identity on the wire. Ids are never reused, so the id IS the generation: a reply for an id nobody holds any more is stale. */
export type GraphId = number;

/** Which elements of a resident graph a task reads, as indices into its `nodes`, `edges` and `findings` arrays. `key` names the content (a memo key). */
export interface Refs {
    graph: GraphId;
    key: string;
    nodes?: Uint32Array;
    edges?: Uint32Array;
    findings?: Uint32Array;
}

/** Positions of some of a subset's nodes: `order[i]` is an index into the subset's nodes, `coords` holds `dims` numbers per entry. Doubles, so a position survives the trip exactly. */
export interface PlacedWire { dims: 2 | 3; order: Uint32Array; coords: Float64Array }

/** The loadable parts of a graph that are big enough to be sent in slices. */
export type LoadField = 'nodes' | 'edges' | 'findings' | 'outlineFiles' | 'outlineLinks';

export interface Layout2DRaw { placed: PlacedWire; bands: Band[]; bounds: Bounds }
export interface Layout3DRaw { placed: PlacedWire; planes: Layout3D['planes'] }

/** The ranking, by position in the request's edges. `incident` is flattened: `refs[i]` owns `edges[offsets[i] .. offsets[i + 1])`. */
export interface RankRaw {
    total: number;
    breaking: Uint32Array;
    rest: Uint32Array;
    refs: string[];
    offsets: Uint32Array;
    edges: Uint32Array;
}

/** What `pathOfStations` and `groupAntiPatterns` read of the stations: the file → station map and each station's name and layer. */
export interface StationLookup {
    /** Names the model this was slimmed from (one number per model): the worker keeps a lookup per graph and reuses it while the key holds, so memos keyed on its maps hit. */
    key: number;
    stationOf: Map<string, string>;
    byId: Map<string, Pick<Station, 'id' | 'name' | 'layer'>>;
}

export interface AntiPatternGroupRaw extends Omit<AntiPatternGroup, 'findings'> { findings: Uint32Array }

/** `whole`: the focus is the graph itself (the very same arrays), so nothing else is sent. */
export interface FocusRaw { whole: boolean; nodes: Uint32Array; edges: Uint32Array }

export interface SurfaceRaw { stations: StationModel; lines: LinesModel; withheld?: string[] }
export interface MatrixRaw { partitions: string[]; cells: Map<string, PartitionCell> }
/** The transit layout as it crosses the wire: every field the view reads, with positions and bandIndex flattened to arrays (no Map crosses the wire). */
export interface TransitLayoutRaw {
    width: number;
    height: number;
    bands: Array<{ layer: string; y: number; h: number }>;
    /** Drawn station ids, in draw order. */
    drawn: string[];
    /** Station id → position, as parallel arrays. */
    positions: Array<{ id: string; x: number; y: number }>;
    /** Station id → band index, as parallel arrays. */
    bandIndex: Array<{ id: string; band: number }>;
    hiddenOnLine: number;
}
export interface TransitRoutesRaw { layout: TransitLayoutRaw; routes: HopRouteWire[] }
interface HopRouteWire { lineId: string; index: number; from: string; to: string; d: string; pts: Array<{ x: number; y: number }>; mid: { x: number; y: number } }

/** Every task: what the main thread asks (`req`) and what the worker answers (`raw`). */
export interface TaskTable {
    layout2d: { req: { refs: Refs; rootId: string }; raw: Layout2DRaw };
    layout3d: { req: { refs: Refs; rootId: string }; raw: Layout3DRaw };
    rankEdges: { req: { refs: Refs }; raw: RankRaw };
    /** The drawn edges of the 2D graph as SVG path data, one per tone bucket (ranked, picked and grouped in the worker). */
    edgePaths: { req: { refs: Refs; placed: PlacedWire }; raw: EdgePath[] };
    /** The drawn edges of the 3D scene as line-segment buffers for a selection. */
    edgeBuffers: { req: { refs: Refs; placed: PlacedWire; selected: string | null }; raw: EdgeBuffer[] };
    mindMap: { req: { refs: Refs; opts: MindOptions }; raw: MindMap };
    surface: { req: { graph: GraphId; changed: string[]; repoConfigName?: string; communityFallback?: string }; raw: SurfaceRaw };
    /** The transit map's layout and hop routes, computed off the main thread from the worker-built stations and lines. */
    transitLayout: { req: { stations: StationModel; lines: LinesModel; width: number; order?: readonly string[] }; raw: TransitRoutesRaw };
    path: { req: { graph: GraphId; refs: string[]; stations: StationLookup }; raw: PathModel };
    insights: { req: { graph: GraphId }; raw: Insights };
    partitionMatrix: { req: { graph: GraphId }; raw: MatrixRaw };
    focus: { req: { graph: GraphId; max: number; keep: string[] }; raw: FocusRaw };
    antiPatterns: { req: { graph: GraphId; layer: string | null; stations?: StationLookup }; raw: AntiPatternGroupRaw[] };
    /** PRD 43 B1a: the stage's marks, once per graph. */
    markSet: { req: { graph: GraphId; strings: Record<string, string> }; raw: MarkSet };
    /** The marks' tone / flags from the lens, the question (+ its pattern `family`) and the overlay, as data. */
    markPaint: {
        req: {
            graph: GraphId; generation: number; lensId: string; questionId: string | null; overlay: Bindings;
            lit: string[] | null; roles: Array<[ref: string, role: TowerRole]> | null; family: string | null;
            /** Compare (PRD 43 C5): mark key or ref → how it differs. Paint only; never a MarkSet input. */
            diff?: Array<[ref: string, kind: DiffKind]> | null;
            model?: ModelInputs;
        };
        raw: MarkPaint;
    };
    /** One camera's layout of the marks: position / scale / extrude for every slot, plus its links, planes and rig. */
    placement: { req: PlacementReq; raw: WirePlacement };
    /** The ranked incident index by slot, once per graph (B5): select slices it on the main thread. */
    stageIncident: { req: { graph: GraphId; generation: number; model?: ModelInputs }; raw: SlotIncidentRaw };
}

/**
 * What a stage model is built from beyond the graph (the markSet request's `changed` and localized `strings`). The paint,
 * placement and incident requests carry it too (the codec copies it from the graph's last markSet request), so whichever
 * realm answers — the worker, or the main thread after a fail-over — builds the SAME model, under the SAME deterministic
 * MarkSet generation, and its answers still match the marks on show.
 */
export interface ModelInputs { strings: Record<string, string> }

export type TaskKind = keyof TaskTable;
export type TaskPriority = 'interactive' | 'normal';

/** Main → worker. */
export type WorkerIn =
    | { type: 'load-begin'; graph: GraphId; shell: object; outline: object | null }
    | { type: 'load-chunk'; graph: GraphId; field: LoadField; items: readonly unknown[] | Uint32Array }
    | { type: 'load-end'; graph: GraphId }
    | { type: 'drop'; graph: GraphId }
    | { type: 'run'; id: number; graph: GraphId; kind: TaskKind; req: unknown; priority?: TaskPriority }
    | { type: 'cancel'; id: number };

/** Worker → main. `graph` echoes the request's, so a reply for a graph that has since been dropped can be told apart. */
export type WorkerOut =
    | { type: 'done'; id: number; graph: GraphId; raw: unknown }
    | { type: 'failed'; id: number; graph: GraphId; message: string };
