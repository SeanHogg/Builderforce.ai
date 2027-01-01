import { describe, expect, it } from 'vitest';
import { buildStageModel } from '../../compute/tasks/stageModel';
import { PLACEMENTS, type PlacementReq } from '../../compute/tasks/placement/index';
import { fileNodesOf } from '../../surface/outlineGraph';
import { withSymbols } from '../../surface/transit/testFixtures';
import { surfaceFixture } from '../../testing';
import type { Placement } from '../types';
import { marksNotInView } from './marksNotInView';

const graph = withSymbols(surfaceFixture());
const model = buildStageModel(graph);
const place = (camera: 'sequence' | 'data', extra: Partial<PlacementReq> = {}): Placement => {
    const task = PLACEMENTS[camera](graph, model, { graph: 1, generation: model.marks.generation, camera, drill: null, unfolded: null, pins: [], pathId: null, viewportBand: 2, lod: 0, ...extra });
    while (!task.step()) { /* run to the end */ }
    return task.result();
};
const caption = (shown: number, total: number) => ({ caption: { shown, total, capped: shown < total } });

describe('marks not in this view', () => {
    it('regression: a view that leaves marks out counts them, and the city leaves none out', () => {
        expect(marksNotInView(caption(4, 10), false)).toBe(6);
        expect(marksNotInView(caption(4, 10), true)).toBe(0);
        expect(marksNotInView(caption(4, 4), false)).toBe(0);
        expect(marksNotInView(null, false)).toBe(0);
    });

    it('regression: the Sequence counts the stations that take no part, not its messages', () => {
        const placed = place('sequence');
        expect(marksNotInView(placed, false)).toBe(model.stations.byId.size - placed.a11y.length);
    });

    it('regression: the Data view counts the files that declare no table, parked or not', () => {
        const files = fileNodesOf(graph);
        const schema = { nodes: [{ id: 'orders', label: 'orders', kind: 'entity' as const, ref: files[0]!.ref }], edges: [] };
        expect(marksNotInView(place('data', { schema }), false)).toBe(files.length - 1);
    });
});
