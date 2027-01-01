/**
 * How each diagram stands on the stage's floor, as DATA: where a node goes, what is drawn under the nodes, how an edge is written.
 * `diagramPlacement.ts` draws any of them the same way and asks for no diagram by name.
 */

import type { WorldPath } from '../../compute/tasks/placement/links';
import type { KnowledgeGraphLabels } from '../../labels';
import { edgeKindLabel } from '../../names';
import type { MarkType } from '../../shapes';
import type { DiagramId } from '../../surface/diagrams/catalog';
import type { Diagram, DiagramEdge, DiagramNode } from '../../surface/diagrams/model';
import { toneIndex } from '../tones';
import { DASH_DESCRIBES, DASH_SOLID, type Caption, type Vec3 } from '../types';

export const PAD = 54, RADIUS = 13;
const STEP = 100, MATRIX_STEP = 44, FLOW_COLUMNS = 12;
/** What an authored position is scaled to: a measured time along the floor, and a strategy map's two axes. */
const TIME_WIDTH = 650, MAP_WIDTH = 650, MAP_DEPTH = 480, FARTHEST = 2400;
const TEXT = toneIndex('text');

export const captionAt = (text: string, position: Vec3, anchor: Caption['anchor'] = 'middle'): Caption =>
    ({ text, position, anchor, tone: TEXT, project: true });

/** A node's turn: where it falls in the list, and in its own group. */
export interface Slot { index: number; columns: number; lane: number | undefined; next: number }
export interface PlacedName { label: string; point: Vec3 }
export type EdgeNotation = 'crow' | 'idef';

export interface DiagramLayout {
    /** Where a node without a position of its own stands. */
    slot(slot: Slot): readonly [x: number, z: number];
    /** An authored position, on this floor. */
    x(value: number): number;
    z(value: number): number;
    /** Every node stands here, whatever position it carries. */
    point?(index: number): Vec3;
    /** What is drawn whether or not anything is connected: lifelines, axes, row names. */
    backdrop?(placed: readonly PlacedName[], labels: KnowledgeGraphLabels): { paths: WorldPath[]; captions: Caption[] };
    /** The connections are counted in cells where a row meets a column, and no lines are drawn. */
    cells?: true;
    /** An edge has a row of its own, above the floor, with its number beside it. */
    row?(index: number): { z: number; height: number };
    notation?(edge: DiagramEdge): EdgeNotation | undefined;
    /** What is written before an edge's own words. */
    prefix?(index: number): string;
    markOf?(node: DiagramNode): MarkType | undefined;
    radius: number;
    tilt: number;
    /** The least floor. `depth` overrides what the nodes need. */
    least: readonly [width: number, depth: number];
    depth?(width: number): number;
}

const bound = (value: number, max: number) => Math.min(max, Math.max(0, value));
const inColumns = ({ index, lane, next }: Slot, columns: number): [number, number] =>
    (lane === undefined ? [index % columns * STEP, Math.floor(index / columns) * STEP] : [next * STEP, lane * STEP * 1.4]);

const GRID: DiagramLayout = {
    slot: (slot) => inColumns(slot, slot.columns),
    x: (value) => bound(value, FARTHEST), z: (value) => bound(value, FARTHEST),
    radius: RADIUS, tilt: 47, least: [PAD * 2, PAD * 2],
};
const FLOW: DiagramLayout = { ...GRID, slot: (slot) => inColumns(slot, FLOW_COLUMNS) };

const STRATEGY: DiagramLayout = {
    ...GRID, x: (value) => bound(value, 1) * MAP_WIDTH, z: (value) => (1 - bound(value, 1)) * MAP_DEPTH, least: [PAD + 720, PAD + 540],
    backdrop: (_, labels) => ({
        paths: [{ pts: [[PAD - 14, 1, PAD - 18], [PAD - 14, 1, PAD + 505], [PAD + 680, 1, PAD + 505]], tone: toneIndex('muted'), width: 1, dash: DASH_SOLID, flags: 0 }],
        captions: [captionAt(labels.surface.code.visibilityAxis, [PAD - 14, 1, PAD - 25], 'start'), captionAt(labels.surface.code.evolutionAxis, [PAD + 680, 1, PAD + 507], 'end')],
    }),
};

const MATRIX: DiagramLayout = {
    ...GRID, point: (index) => [PAD + (index + 1) * MATRIX_STEP, 0, PAD], cells: true, radius: 9, tilt: 70, depth: (width) => width,
    backdrop: (placed) => ({ paths: [], captions: placed.map(({ label, point }) => captionAt(label, [PAD, 1, point[0]], 'end')) }),
};

const sequence = ({ edges }: Diagram): DiagramLayout => {
    const end = PAD + (edges.length + 2) * 36;
    return {
        ...GRID, slot: ({ index }) => [index * STEP, 0], depth: () => end + PAD,
        backdrop: (placed) => ({
            paths: placed.map(({ point }) => ({ pts: [point, [point[0], 0, end]], tone: toneIndex('muted'), width: 1, dash: DASH_DESCRIBES, flags: 0 })), captions: [],
        }),
        row: (index) => ({ z: PAD + 36 * (index + 1), height: 8 + (index % 3) * 4 }),
    };
};

const timing = ({ nodes }: Diagram): DiagramLayout => {
    const times = nodes.flatMap(({ x }) => (x === undefined ? [] : [x]));
    const first = times.length ? Math.min(...times) : 0;
    const duration = times.length ? Math.max(1, Math.max(...times) - first) : 1;
    const across = (time: number) => (time - first) / duration * TIME_WIDTH;
    return {
        ...GRID, x: across, least: [PAD + 720, PAD * 2],
        backdrop: () => ({
            paths: times.length ? [{ pts: [[PAD, 1, PAD / 2], [PAD + TIME_WIDTH, 1, PAD / 2]], tone: TEXT, width: 1, dash: DASH_SOLID, flags: 0 }] : [],
            captions: [...new Set(times)].map((time) => captionAt(String(time), [PAD + across(time), 1, PAD / 2])),
        }),
    };
};

/** A diagram that is not here stands in a plain grid. */
const LAYOUTS: Partial<Record<DiagramId, DiagramLayout | ((model: Diagram) => DiagramLayout)>> = {
    bpmnProcess: FLOW, bpmnCollaboration: FLOW, bpmnChoreography: FLOW, bpmnConversation: FLOW, flowchart: FLOW,
    valueStream: FLOW, activityDiagram: FLOW, sdl: FLOW, nassi: FLOW,
    timingDiagram: timing, sequenceDiagram: sequence, msc: sequence,
    wardley: STRATEGY, dsm: MATRIX,
    erdIdef1x: { ...GRID, notation: () => 'idef' },
    erd: { ...GRID, notation: ({ kind }) => (/many$/i.test(kind) ? 'crow' : undefined) },
    communicationDiagram: { ...GRID, prefix: (index) => `${index + 1}. ` },
    dfdGane: { ...GRID, markOf: ({ kind }) => (kind === 'process' ? 'system' : undefined) },
};

export function diagramLayout(id: DiagramId, model: Diagram): DiagramLayout {
    const layout = LAYOUTS[id] ?? GRID;
    return typeof layout === 'function' ? layout(model) : layout;
}

/** Chen's notation draws a relationship as a mark of its own, between the two things it relates. */
function withRelationshipMarks({ nodes, edges }: Diagram, labels: KnowledgeGraphLabels): Diagram {
    const markId = (index: number) => `relationship:${index}`;
    return {
        nodes: [...nodes, ...edges.map((edge, index) => ({ id: markId(index), kind: 'relationship', label: edge.label ?? edgeKindLabel(labels, edge.kind) }))],
        edges: edges.flatMap((edge, index) => [
            { from: edge.from, to: markId(index), kind: edge.kind },
            { from: markId(index), to: edge.to, kind: edge.kind },
        ]),
    };
}

/** The model as its notation draws it. */
export const drawnModel = (id: DiagramId, model: Diagram, labels: KnowledgeGraphLabels): Diagram => (id === 'erdChen' ? withRelationshipMarks(model, labels) : model);
