import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as labels } from '../../../labels';
import { worldChangeCounts } from '../../../stage/host/worldChanges';
import { placementReqOf } from '../../../stage/host/placementRequest';
import { bandStrings } from '../../../surface/bands';
import type { WorkingChange } from '../../../surface/changes/types';
import { surfaceFixture } from '../../../testing';
import { unpackPlacement } from '../../placementWire';
import { ComputeStore } from '../../store';
import { placement } from '../stage';
import { stageModelOf } from '../stageModel';
import { NO_CHANNELS, changesKeyOf, placementCacheKey, type WorldFileChange } from './request';

/** The Changes port's set as VS Code reports it: working-tree paths with their line counts, one file with none. */
const files: WorkingChange[] = [
    { path: 'api/routes.ts', status: 'modified', added: 10, removed: 2 },
    { path: 'api/useCase.ts', status: 'modified', added: 2, removed: 1 },
    { path: 'web/page.tsx', status: 'modified' },
];

const setup = () => {
    const store = new ComputeStore();
    const graph = surfaceFixture();
    store.adopt(1, graph);
    const model = stageModelOf(store, 1, bandStrings(labels));
    const draw = (changes?: readonly WorldFileChange[]) => {
        const task = placement(store, { graph: 1, generation: model.marks.generation, camera: 'world',
            drill: null, viewportBand: 4, pins: [], pathId: null, unfolded: null, lod: 0, ...(changes ? { changes } : {}) });
        while (!task.step()) { /* drain the real worker task */ }
        return unpackPlacement(task.result());
    };
    return { graph, draw };
};

describe('regression: the code city captions each building with its working changes', () => {
    it('sums a real change set over the building\'s files into its caption (`API +12 −3`)', () => {
        const { graph, draw } = setup();
        const counts = worldChangeCounts(graph.scope.rootId, files);
        const names = draw(counts).level!.children.map(c => c.name);
        expect(names.filter(name => name.endsWith(' +12 −3'))).toHaveLength(1);
        // A file the host gave no counts for adds nothing, and a building with no changes keeps its bare name.
        expect(names.filter(name => /[+−]\d/.test(name))).toHaveLength(1);
        expect(draw().level!.children.map(c => c.name).some(name => /[+−]\d/.test(name))).toBe(false);
    });

    it('keys the World placement by the change set, and leaves other cameras\' keys alone', () => {
        const { graph } = setup();
        const counts = worldChangeCounts(graph.scope.rootId, files);
        const inputs = { graph, generation: 1, viewportBand: 4, channels: NO_CHANNELS, symbols: [], hiddenStations: [] };
        const world = placementReqOf({ ...inputs, changes: counts }, 'world', undefined, null, 0, null);
        expect(world.changes).toEqual(counts);
        expect(placementCacheKey('1', { ...world, graph: 1 })).toContain(`c:${changesKeyOf(counts)}`);
        expect(placementReqOf({ ...inputs, changes: counts }, 'graph', undefined, null, 0, null).changes).toBeUndefined();
        const bare = placementReqOf(inputs, 'world', undefined, null, 0, null);
        expect(placementCacheKey('1', { ...bare, graph: 1 })).not.toContain('c:');
    });
});
