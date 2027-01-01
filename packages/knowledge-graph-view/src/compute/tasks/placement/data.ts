/**
 * The Data placement (mockup VIEWS `data`, PLACEMENTS.data / DECOR.data): the SAME marks placed over the project's
 * tables. Each entity of the schema (the ONE schema model the main thread derives, `useDiagramSchema` → `schemaDiagram`,
 * carried in `PlacementReq.schema`; the worker reads no source) is a slab on the ground with its name and fields; its
 * relations are lines between the slabs, captioned; the file that declares an entity stands at the slab's front edge
 * (a file declaring several stands at its first). The files that declare no table are parked in a row below the slabs
 * (mockup `parkRow`: twelve to a line, small), at most {@link DATA_METRICS.parked} ("+N more"); every other mark is
 * anchored hidden (rule 4). Pure.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { fileNodesOf } from '../../../surface/outlineGraph';
import { BG_TONE, toneIndex } from '../../../stage/tones';
import type { A11yItem, Caption, LabelRun, Placement, PlaneSpec } from '../../../stage/types';
import { fillTemplate } from '../../../template';
import type { StageModel } from '../stageModel';
import { anchorHidden, draftFor, show, VISIBLE } from './anchor';
import { CAMERA_WORD, wordIn } from './cameraStrings';
import { polylineBatch, type WorldPath } from './links';
import { placementKeyOf, type PlacementReq } from './request';

/**
 * The mockup's units scaled by its slab (7 wide → 200): a parked mark is 0.55 of a file mark, 2.3 apart along a line of
 * twelve, lines 2 apart.
 */
export const DATA_METRICS = { slabWidth: 200, slabDepth: 120, gap: 64, margin: 24, fields: 5, fileScale: 8,
    parkPerLine: 12, parkPitch: 66, parkLine: 57, parkScale: 0.55, parked: 120 } as const;

/** Where the i-th parked mark stands: twelve to a line centred on `cx`, the lines from `z` down (mockup `parkRow`). */
export function parkAt(i: number, cx: number, z: number): { x: number; z: number } {
    const { parkPerLine: n, parkPitch, parkLine } = DATA_METRICS;
    return { x: cx + ((i % n) - (n - 1) / 2) * parkPitch, z: z + Math.floor(i / n) * parkLine };
}

const TEXT = toneIndex('text');
const MUTED = toneIndex('muted');
const ACCENT = toneIndex('accent');
const SLAB_TONES = [toneIndex('plane'), toneIndex('bg')];

/** Where each entity's slab lies: a square-ish grid, row-major, in the schema's order. */
export function slabGrid(count: number): { cols: number; at(i: number): { x: number; z: number } } {
    const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
    const { slabWidth, slabDepth, gap, margin } = DATA_METRICS;
    return { cols, at: (i) => ({ x: margin + (i % cols) * (slabWidth + gap), z: margin + Math.floor(i / cols) * (slabDepth + gap) }) };
}

const tail = (ref: string): string => ref.slice(ref.lastIndexOf('/') + 1) || ref;

export function placeData(g: KnowledgeGraph, model: StageModel, req: PlacementReq): Placement {
    const { marks, strings } = model;
    const schema = req.schema ?? { nodes: [], edges: [] };
    const { slabWidth: W, slabDepth: D, gap, margin, fields, fileScale } = DATA_METRICS;
    const grid = slabGrid(schema.nodes.length);
    const d = draftFor(marks.keys.length);
    const planes: PlaneSpec[] = [], captions: Caption[] = [], labels: LabelRun[] = [], a11y: A11yItem[] = [];
    const centre = new Map<string, [number, number]>();
    schema.nodes.forEach((entity, i) => {
        const { x, z } = grid.at(i);
        centre.set(entity.id, [x + W / 2, z + D / 2]);
        planes.push({ kind: 'band', min: [x, -0.5, z], max: [x + W, -0.5, z + D], tone: SLAB_TONES[i % 2]!, edge: MUTED });
        captions.push({ text: entity.label, position: [x + 10, 0, z + 16], anchor: 'start', tone: TEXT, role: 'plane' });
        const members = entity.members ?? [];
        members.slice(0, fields).forEach((m, k) => captions.push({ text: m.text, position: [x + 10, 0, z + 34 + k * 14], anchor: 'start', tone: MUTED, font: 'mono' }));
        if (members.length > fields) {
            const more = fillTemplate(wordIn(strings, CAMERA_WORD.more), { count: members.length - fields });
            captions.push({ text: more, position: [x + 10, 0, z + 34 + fields * 14], anchor: 'start', tone: MUTED });
        }
        // The declaring file's mark at the slab's front edge (first entity wins, so a mark is never shown twice).
        const slot = entity.ref ? model.nodeSlot.get(entity.ref) : undefined;
        if (slot === undefined || d.placed[slot] === VISIBLE) return;
        show(d, slot, x + W - 16, 0, z + D - 16, fileScale);
        labels.push({ slot, text: tail(entity.ref!), offsetPx: [0, fileScale + 10], font: 'mono', size: 10, weight: 400, anchor: 'middle',
            tone: TEXT, halo: { tone: BG_TONE, px: 3 }, priority: 0, scale: 'world' });
        a11y.push({ slot, label: marks.tooltip[slot] ?? marks.label[slot] ?? entity.ref! });
    });
    const paths: WorldPath[] = [];
    for (const edge of schema.edges) {
        const a = centre.get(edge.from), b = centre.get(edge.to);
        if (!a || !b || edge.from === edge.to) continue;
        paths.push({ pts: [[a[0], 0, a[1]], [b[0], 0, b[1]]], tone: ACCENT, width: 2, dash: 0, flags: 0 });
        const text = edge.label ?? edge.kind;
        if (text) captions.push({ text, position: [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2], anchor: 'middle', tone: MUTED });
    }
    const rows = Math.max(1, Math.ceil(schema.nodes.length / grid.cols));
    const slabsWidth = 2 * margin + grid.cols * W + (grid.cols - 1) * gap, slabsHeight = 2 * margin + rows * D + (rows - 1) * gap;
    // The files that declare no table, parked in a row below the slabs (mockup `parkRow(rest(ms, out), out, 20)`).
    const { parkPerLine, parkPitch, parkLine, parkScale, parked: cap } = DATA_METRICS;
    const rest = fileNodesOf(g).flatMap((n) => { const slot = model.nodeSlot.get(n.ref); return slot === undefined || d.placed[slot] === VISIBLE ? [] : [slot]; });
    const park = rest.slice(0, cap);
    const parkWidth = 2 * margin + parkPerLine * parkPitch;
    const width = Math.max(slabsWidth, park.length ? parkWidth : 0), parkTop = slabsHeight + parkLine / 2;
    park.forEach((slot, i) => {
        const at = parkAt(i, width / 2, parkTop);
        show(d, slot, at.x, 0, at.z, fileScale * parkScale);
        a11y.push({ slot, label: marks.tooltip[slot] ?? marks.label[slot] ?? marks.keys[slot] ?? '' });
    });
    if (rest.length > park.length) {
        const last = parkAt(park.length - 1, width / 2, parkTop);
        captions.push({ text: fillTemplate(wordIn(strings, CAMERA_WORD.more), { count: rest.length - park.length }), position: [width / 2, 0, last.z + parkLine / 2], anchor: 'middle', tone: MUTED });
    }
    const height = park.length ? parkAt(park.length - 1, width / 2, parkTop).z + parkLine + margin : slabsHeight;
    anchorHidden(marks, d, 'station', [width / 2, 0, height / 2]);
    return {
        generation: marks.generation, cacheKey: placementKeyOf(marks, req), anchor: 'station',
        position: d.position, scale: d.scale, extrude: d.extrude,
        links: paths.length ? [polylineBatch('edge', paths, 'world')] : [], planes, labels, captions, a11y,
        caption: { shown: a11y.length, total: a11y.length + rest.length - park.length, capped: rest.length > park.length },
        notInView: rest.length,
        bounds: { min: [0, 0, 0], max: [width, 0, height] },
        rig: {
            projection: 'orthographic', frame: 'fill',
            home: { position: [width / 2, 1000, height / 2], target: [width / 2, 0, height / 2], up: [0, 0, -1] },
            depth: { tilt: [0, 60], orbit: false },
        },
    };
}
