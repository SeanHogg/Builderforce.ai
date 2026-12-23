import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../../labels';
import { bandStrings } from '../../../surface/bands';
import { fileNodesOf } from '../../../surface/outlineGraph';
import type { Diagram } from '../../../surface/diagrams/model';
import { withSymbols } from '../../../surface/transit/testFixtures';
import { surfaceFixture } from '../../../testing';
import type { Placement } from '../../../stage/types';
import { placementReqOf, placementWaits } from '../../../stage/host/placementRequest';
import { buildStageModel } from '../stageModel';
import { cameraStrings } from './cameraStrings';
import { DATA_METRICS, parkAt, placeData, slabGrid } from './data';
import { PLACEMENTS, placementCacheKey, type PlacementReq } from './index';
import { schemaKeyOf } from './request';

const graph = withSymbols(surfaceFixture());
const model = buildStageModel(graph, { ...bandStrings(L), ...cameraStrings(L) });
const { marks } = model;
const [first, second] = fileNodesOf(graph);
const SCHEMA: Diagram = {
    nodes: [
        { id: 'orders', label: 'orders', kind: 'entity', ref: first!.ref, members: [{ text: 'id int' }, { text: 'user_id int' }] },
        { id: 'users', label: 'users', kind: 'entity', ref: second!.ref, members: Array.from({ length: 9 }, (_, i) => ({ text: `f${i} text` })) },
        { id: 'items', label: 'items', kind: 'entity', ref: first!.ref, members: [] },
    ],
    edges: [{ from: 'orders', to: 'users', kind: 'foreignKey', label: 'user_id' }],
};
const req = (schema?: Diagram): PlacementReq => ({ graph: 1, generation: marks.generation, camera: 'data', drill: null, unfolded: null, pins: [], pathId: null, viewportBand: 2, lod: 0, ...(schema ? { schema } : {}) });
const place = (schema?: Diagram): Placement => { const t = PLACEMENTS.data(graph, model, req(schema)); while (!t.step()); return t.result(); };

describe('the Data placement (mockup VIEWS data: the tables and their links, a placement of the same marks)', () => {
    it('lays one slab per entity, captions its name and fields ("+N more" past the cap), and a line per relation', () => {
        const p = place(SCHEMA);
        expect(p.planes).toHaveLength(3);
        const texts = p.captions.map((c) => c.text);
        for (const name of ['orders', 'users', 'items', 'id int', 'user_id']) expect(texts).toContain(name);
        expect(texts.filter((t) => /^f\d text$/.test(t))).toHaveLength(DATA_METRICS.fields);
        expect(p.links).toHaveLength(1);
        expect(p.links[0]!.family).toBe('edge');
        expect(p.rig.frame).toBe('fill');
    });

    it('stands each declaring file at its first entity\'s slab, never twice, and anchors every non-file mark hidden', () => {
        const p = place(SCHEMA);
        const shown = p.a11y.map((a) => a.slot);
        expect(new Set(shown).size).toBe(shown.length);
        const files = new Set(fileNodesOf(graph).map((f) => model.nodeSlot.get(f.ref)!));
        expect(new Set(shown)).toEqual(files);
        const n = marks.keys.length;
        for (let i = 0; i < n; i++) {
            expect(Number.isFinite(p.position[i * 3]!)).toBe(true);
            if (!shown.includes(i)) expect(p.scale[i]).toBe(0);
        }
        const firstSlot = model.nodeSlot.get(first!.ref)!, { x, z } = slabGrid(3).at(0);
        expect(p.position[firstSlot * 3]).toBeGreaterThan(x);
        expect(p.position[firstSlot * 3 + 2]).toBeGreaterThan(z);
        expect(p.scale[firstSlot]).toBe(DATA_METRICS.fileScale);
    });

    it('regression: the files that declare no table are parked in a row below the slabs (mockup parkRow), not hidden', () => {
        const p = place(SCHEMA);
        const declaring = new Set([first!.ref, second!.ref]);
        const parked = fileNodesOf(graph).filter((f) => !declaring.has(f.ref)).map((f) => model.nodeSlot.get(f.ref)!);
        expect(parked.length).toBeGreaterThan(0);
        const slabsBottom = Math.max(...p.planes.map((plane) => plane.max[2]));
        parked.forEach((slot, i) => {
            expect(p.scale[slot]).toBeCloseTo(DATA_METRICS.fileScale * DATA_METRICS.parkScale);
            expect(p.position[slot * 3 + 2]).toBeGreaterThan(slabsBottom);
            if (i > 0 && i < DATA_METRICS.parkPerLine) expect(p.position[slot * 3]! - p.position[parked[i - 1]! * 3]!).toBeCloseTo(DATA_METRICS.parkPitch);
        });
        expect(p.bounds.max[2]).toBeGreaterThan(Math.max(...parked.map((slot) => p.position[slot * 3 + 2]!)));
    });

    it('parks twelve to a line, centred, the lines stepping down', () => {
        expect(parkAt(0, 0, 0).x).toBeCloseTo(-5.5 * DATA_METRICS.parkPitch);
        expect(parkAt(11, 0, 0).x).toBeCloseTo(5.5 * DATA_METRICS.parkPitch);
        expect(parkAt(12, 0, 10)).toEqual({ x: parkAt(0, 0, 10).x, z: 10 + DATA_METRICS.parkLine });
    });

    it('with no schema read yet draws no slabs and parks every file', () => {
        const p = place();
        expect(p.planes).toHaveLength(0);
        expect(p.links).toHaveLength(0);
        expect(p.a11y).toHaveLength(Math.min(fileNodesOf(graph).length, DATA_METRICS.parked));
    });

    it('placeData with `schema` undefined (a codec that dropped the field) or an empty schema still places every file, finite', () => {
        const run = (r: PlacementReq): Placement => placeData(graph, model, r);
        for (const p of [run({ ...req(), schema: undefined } as unknown as PlacementReq), run(req({ nodes: [], edges: [] }))]) {
            expect(p.planes).toHaveLength(0);
            expect(p.a11y).toHaveLength(Math.min(fileNodesOf(graph).length, DATA_METRICS.parked));
            for (let i = 0; i < marks.keys.length * 3; i++) expect(Number.isFinite(p.position[i]!)).toBe(true);
        }
    });

    it('lays the slabs out in a square-ish grid', () => {
        expect(slabGrid(1).cols).toBe(1);
        expect(slabGrid(4).cols).toBe(2);
        expect(slabGrid(5).cols).toBe(3);
        expect(slabGrid(4).at(3).z).toBeGreaterThan(slabGrid(4).at(0).z);
    });
});

describe('the Data request', () => {
    it('regression: the schema is part of the key, and only the Data camera carries it', () => {
        expect(placementCacheKey('1', req(SCHEMA))).not.toBe(placementCacheKey('1', req()));
        expect(schemaKeyOf(SCHEMA)).toBe(schemaKeyOf({ ...SCHEMA }));
        expect(schemaKeyOf(SCHEMA)).not.toBe(schemaKeyOf({ ...SCHEMA, edges: [] }));
        const inputs = { graph, generation: 1, viewportBand: 2, symbols: [], hiddenStations: [], schema: SCHEMA };
        expect(placementReqOf(inputs, 'data', undefined, null, 0, null).schema).toBe(SCHEMA);
        expect(placementReqOf(inputs, 'graph', undefined, null, 0, null).schema).toBeUndefined();
    });

    it('regression: the Data placement waits for its first schema instead of laying out an empty one (every file parked, then a jump)', () => {
        expect(placementWaits('data', null)).toBe(true);
        expect(placementWaits('data', undefined)).toBe(true);
        expect(placementWaits('data', SCHEMA)).toBe(false);
        expect(placementWaits('graph', null)).toBe(false);
    });

    it('regression: a renamed column, table label or declaring file changes the key, so the Data placement re-places', () => {
        const key = schemaKeyOf(SCHEMA);
        const withNode = (patch: Partial<Diagram['nodes'][number]>): Diagram => ({ ...SCHEMA, nodes: [{ ...SCHEMA.nodes[0]!, ...patch }, ...SCHEMA.nodes.slice(1)] });
        expect(schemaKeyOf(withNode({ members: [{ text: 'id int' }, { text: 'customer_id int' }] }))).not.toBe(key);
        expect(schemaKeyOf(withNode({ label: 'purchases' }))).not.toBe(key);
        expect(schemaKeyOf(withNode({ ref: second!.ref }))).not.toBe(key);
        expect(schemaKeyOf(withNode({ members: [{ text: 'id int', ref: 'x' }, { text: 'user_id int' }] }))).not.toBe(key);
        expect(schemaKeyOf(withNode({}))).toBe(key);
    });
});
