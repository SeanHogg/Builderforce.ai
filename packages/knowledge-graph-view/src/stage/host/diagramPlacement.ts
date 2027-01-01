import { polylineBatch, type WorldPath } from '../../compute/tasks/placement/links';
import { pathOf } from '../../graphModel';
import type { KnowledgeGraphLabels } from '../../labels';
import { edgeKindLabel } from '../../names';
import type { MarkType } from '../../shapes';
import type { DiagramId } from '../../surface/diagrams/catalog';
import type { Diagram, DiagramEdge, DiagramNode } from '../../surface/diagrams/model';
import { tailOf } from '../../surface/outlineGraph';
import { toneIndex } from '../tones';
import { DASH_DESCRIBES, DASH_SOLID, DASH_UNTESTED, type Caption, type Placement, type Vec3 } from '../types';
import { captionAt, diagramLayout, drawnModel, PAD, RADIUS, type DiagramLayout, type EdgeNotation } from './diagramLayouts';
import { floorRig, markScene } from './markScene';

export interface DiagramScene { id: DiagramId; model: Diagram }

const kinds: Readonly<Partial<Record<string, MarkType>>> = {
    system: 'system', package: 'system', component: 'system', container: 'system', node: 'unit',
    class: 'class', instance: 'class', part: 'class', artifact: 'source', interface: 'interface', stereotype: 'interface',
    method: 'function', function: 'function', activity: 'function', process: 'function', useCase: 'function',
    state: 'entity', actor: 'entity', participant: 'entity', interaction: 'entity',
    data: 'data', entity: 'class', datastore: 'data', relationship: 'test', decision: 'test', gateway: 'test',
    event: 'function', place: 'function', transition: 'source', service: 'unit', external: 'external',
    requirement: 'claim', constraint: 'interface', block: 'system', port: 'interface',
    parallel: 'system', final: 'function', history: 'section', conversation: 'claim', milestone: 'section', sentry: 'claim',
    command: 'unit', aggregate: 'class', policy: 'interface',
};

export function diagramMarkType(kind: string): MarkType {
    if (Object.hasOwn(kinds, kind)) return kinds[kind] ?? 'source';
    const name = kind.replace(/^(business|application|technology|strategy|motivation)/i, '').toLowerCase();
    if (Object.hasOwn(kinds, name)) return kinds[name] ?? 'source';
    if (/component|stage/.test(name)) return 'system';
    if (name.includes('task')) return 'function';
    if (/goal|driver|outcome/.test(name)) return 'claim';
    return 'source';
}
export const diagramKey = (id: string): string => `diagram:${id}`;
export const diagramName = (node: DiagramNode): string => {
    const path = node.ref ? pathOf(node.ref) : undefined;
    return path && node.label === path ? tailOf(path) : node.label;
};

/** More words than this over the lines are a smear. */
const MAX_EDGE_CAPTIONS = 120;

interface Mark { node: DiagramNode; point: Vec3; key: string; label: string }

/** Offset the ends to the marks' rims. Arrowheads use the stage's own line batches. */
function connection(edge: DiagramEdge, [a, b]: readonly [Vec3, Vec3], notation: EdgeNotation | undefined, lit: boolean): { path: WorldPath; arrow: WorldPath; centre: Vec3 } {
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const length = Math.hypot(dx, dz);
    const x = length ? dx / length : 1, z = length ? dz / length : 0, h = a[1] + 1;
    const rim = Math.min(RADIUS, length / 3);
    const start: Vec3 = [a[0] + x * rim, h, a[2] + z * rim];
    const end: Vec3 = length ? [b[0] - x * rim, h, b[2] - z * rim] : [b[0] + RADIUS, h, b[2] + 6];
    const px = end[0] - x * 8, pz = end[2] - z * 8;
    const dash = edge.measured === false ? DASH_UNTESTED : ['references', 'implements', 'dependency'].includes(edge.kind) || notation === 'idef' && !/^identifying/i.test(edge.kind) ? DASH_DESCRIBES : DASH_SOLID;
    const tone = toneIndex(lit ? 'lit' : edge.kind === 'calls' ? 'l1' : 'edge'), width = lit ? 3 : 1.5;
    const pts: Vec3[] = length ? [start, end] : [[a[0] + RADIUS, h, a[2] - 6], [a[0] + 30, h, a[2] - 6], [a[0] + 30, h, a[2] + 6], end];
    return {
        path: { pts, tone, width, dash, flags: 0 },
        arrow: { pts: notation === 'idef' ? [[end[0] - z * 2, h, end[2] + x * 2], [end[0] + z * 2, h, end[2] - x * 2]]
            : notation === 'crow'
            ? [[end[0] - z * 6, h, end[2] + x * 6], [px, h, pz], [end[0] + z * 6, h, end[2] - x * 6]]
            : [[px - z * 4, h, pz + x * 4], end, [px + z * 4, h, pz - x * 4]], tone, width: notation === 'idef' ? 4 : width, dash: DASH_SOLID, flags: 0 },
        centre: length ? [(a[0] + b[0]) / 2, h, (a[2] + b[2]) / 2] : [a[0] + 34, h, a[2]],
    };
}

/** The nodes on the floor, and the members of each group, in the order the groups are first named. */
function placeNodes(model: Diagram, layout: DiagramLayout): { nodes: Mark[]; groups: Map<string, Mark[]> } {
    const columns = Math.max(1, Math.ceil(Math.sqrt(model.nodes.length)));
    const lanes = new Map<string, number>();
    for (const { group } of model.nodes) if (group && !lanes.has(group)) lanes.set(group, lanes.size);
    const groups = new Map<string, Mark[]>([...lanes.keys()].map((group) => [group, []]));
    const nodes = model.nodes.map((node, index): Mark => {
        const members = node.group ? groups.get(node.group) : undefined;
        const [x, z] = layout.slot({ index, columns, lane: node.group ? lanes.get(node.group) : undefined, next: members?.length ?? 0 });
        const point: Vec3 = layout.point?.(index)
            ?? [PAD + (node.x === undefined ? x : layout.x(node.x)), 0, PAD + (node.y === undefined ? z : layout.z(node.y))];
        const mark = { node, point, key: diagramKey(node.id), label: diagramName(node) };
        members?.push(mark);
        return mark;
    });
    return { nodes, groups };
}

/** How many connections run from each row to each column, as a mark where the two meet. */
function countCells(edges: readonly DiagramEdge[], nodes: readonly Mark[]): Mark[] {
    const indexOf = new Map(nodes.map(({ node }, index) => [node.id, index]));
    const cells = new Map<string, number>();
    for (const edge of edges) {
        const from = indexOf.get(edge.from), to = indexOf.get(edge.to);
        if (from === undefined || to === undefined) continue;
        const key = JSON.stringify([from, to]);
        cells.set(key, (cells.get(key) ?? 0) + (edge.count ?? 1));
    }
    return [...cells].map(([key, count]) => {
        const [row, col] = JSON.parse(key) as [number, number];
        const from = nodes[row]!, to = nodes[col]!;
        return { node: { id: key, kind: 'component', label: `${from.label} → ${to.label} · ${count}` },
            key: `diagram-cell:${key}`, point: [to.point[0], 0, from.point[0]], label: String(count) };
    });
}

interface Drawn { paths: WorldPath[]; arrows: WorldPath[]; captions: Caption[] }

/** The connections, each with its arrowhead and its words, onto what is drawn already. */
function drawEdges(edges: readonly DiagramEdge[], nodes: readonly Mark[], layout: DiagramLayout, { labels, lit, drawn }: { labels: KnowledgeGraphLabels; lit: number | undefined; drawn: Drawn }): void {
    const pointOf = new Map(nodes.map(({ node, point }) => [node.id, point]));
    for (const [index, edge] of edges.entries()) {
        const a = pointOf.get(edge.from), b = pointOf.get(edge.to);
        if (!a || !b) continue;
        const row = layout.row?.(index);
        const ends: [Vec3, Vec3] = row ? [[a[0], row.height, row.z], [b[0], row.height, row.z]] : [a, b];
        const { path, arrow, centre } = connection(edge, ends, layout.notation?.(edge), index === lit);
        drawn.paths.push(path);
        drawn.arrows.push(arrow);
        if (row) {
            for (const end of ends) drawn.paths.push({ pts: [[end[0], 0, row.z], end], tone: toneIndex('muted'), width: 1, dash: DASH_SOLID, flags: 0 });
            drawn.captions.push({ ...captionAt(String(index + 1), [PAD - 25, row.height + 2, row.z], 'end'), role: 'step' });
        }
        if (index >= MAX_EDGE_CAPTIONS) continue;
        const count = (edge.count ?? 1) > 1 ? ` (${edge.count})` : '';
        drawn.captions.push(captionAt(`${layout.prefix?.(index) ?? ''}${edge.label ?? edgeKindLabel(labels, edge.kind)}${count}`, centre));
    }
}

/** The ground a group's members stand on, with its name. */
function groupGround(group: string, members: readonly Mark[]): { plane: NonNullable<Placement['planes']>[number]; caption: Caption } {
    const xs = members.map(({ point }) => point[0]), zs = members.map(({ point }) => point[2]);
    const left = Math.max(0, Math.min(...xs) - 30), start = Math.max(0, Math.min(...zs) - 34);
    return {
        plane: { kind: 'partition', min: [left, 0.1, start], max: [Math.max(...xs) + 30, 0.1, Math.max(...zs) + 30], tone: toneIndex('room'), edge: toneIndex('edge') },
        caption: captionAt(group, [left + 4, 1, start + 9], 'start'),
    };
}

/**
 * Diagram views supply data and placement to the existing stage, including imported nodes with no source slot. `lit` is the edge
 * being walked now (its index in the model), drawn over the rest.
 */
export function placeDiagram({ id, model: given }: DiagramScene, labels: KnowledgeGraphLabels, generation: number, lit?: number) {
    const model = drawnModel(id, given, labels);
    const layout = diagramLayout(id, model);
    const { nodes, groups } = placeNodes(model, layout);
    const drawn: Drawn = { arrows: [], ...layout.backdrop?.(nodes, labels) ?? { paths: [], captions: [] } };
    if (!layout.cells) drawEdges(model.edges, nodes, layout, { labels, lit, drawn });
    const all = layout.cells ? [...nodes, ...countCells(model.edges, nodes)] : nodes;
    const cacheKey = `diagram:${id}:${generation}`;
    const { marks, paint, placed, top } = markScene(all.map(({ node, point, key, label }, slot) => {
        const type = layout.markOf?.(node) ?? diagramMarkType(node.kind);
        return {
            key, type, point, label, name: node.label, title: node.ref ? pathOf(node.ref) ?? node.label : node.label,
            tone: toneIndex(type === 'data' ? 'catData' : type === 'interface' ? 'muted' : 'accent'), priority: slot < nodes.length ? 2 : 1,
        };
    }), { digest: cacheKey, generation, radius: layout.radius });
    const width = Math.max(layout.least[0], ...all.map(({ point }) => point[0] + PAD));
    const depth = layout.depth?.(width) ?? Math.max(layout.least[1], ...all.map(({ point }) => point[2] + PAD));
    const grounds = [...groups].map(([group, members]) => groupGround(group, members));
    const placement: Placement = {
        generation, cacheKey, anchor: 'station', ...placed,
        links: [polylineBatch('edge', drawn.paths, 'px'), polylineBatch('arrow', drawn.arrows, 'px')],
        planes: [{ kind: 'room', min: [0, -4, 0], max: [width, 0, depth], tone: toneIndex('floor'), edge: toneIndex('edge') }, ...grounds.map(({ plane }) => plane)],
        captions: [...drawn.captions, ...grounds.map(({ caption }) => caption)],
        bounds: { min: [0, -4, 0], max: [width, top, depth] },
        rig: floorRig(width, depth, top, layout.tilt),
    };
    return { marks, paint, placement };
}
