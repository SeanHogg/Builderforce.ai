import { describe, expect, it } from 'vitest';
import type { InstancedMesh } from 'three';
import { WORLD_GEOMETRY } from '@builderforce/agent-world/placement';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as labels } from '../../../labels';
import { bandStrings } from '../../../surface/bands';
import { worldLayerRef } from '../../../surface/transit/worldFloor';
import { surfaceFixture } from '../../../testing';
import { PlaneLayer } from '../../../stage/planes/PlaneLayer';
import { createStats } from '../../../stage/stats';
import { toneIndex } from '../../../stage/tones';
import { ComputeStore } from '../../store';
import { placement } from '../stage';
import { stageModelOf } from '../stageModel';
import { U } from './levelGeometry';

describe('regression: the World camera places the graph on the shared stage', () => {
    it('carries roads, districts, storeys, file anchors, an exploded building and a filtered elevator floor through the worker', () => {
        const store = new ComputeStore();
        const graph = surfaceFixture();
        store.adopt(1, graph);
        const model = stageModelOf(store, 1, bandStrings(labels));
        const draw = (drill: string | null, camera: 'world' | 'map' = 'world') => {
            const task = placement(store, { graph: 1, generation: model.marks.generation, camera,
                drill, viewportBand: 4, pins: [], pathId: null, unfolded: null, lod: 0 });
            while (!task.step()) { /* drain the real worker task */ }
            return task.result();
        };
        const world = draw(null);
        expect(draw(null, 'map')).toEqual(world);
        const station = model.stations.stations.find(s => s.name === 'API')!;
        const slot = model.stationSlot.get(station.id)!;
        expect(world.scale[slot]).toBeGreaterThan(0);
        expect(world.planes.filter(p => p.tone === toneIndex('district')).length).toBeGreaterThan(0);
        expect(world.planes.some(p => p.tone === toneIndex('envelope') &&
            Math.abs(p.max[0] - p.min[0] - WORLD_GEOMETRY.footprint * U) < 1e-6)).toBe(true);
        expect(world.links[0]!.group.length).toBe(world.planes.filter(p => p.tone === toneIndex('district')).length);
        const building = draw('package:' + station.id);
        expect(building.worldFloors!.buildingId).toBe(station.id);
        const floors = building.worldFloors!.floors;
        expect(floors.length).toBeGreaterThan(1);
        expect(building.planes.filter(p => p.wireframe)).toHaveLength(floors.length);
        const floor = floors[0]!;
        const one = draw('layer:' + worldLayerRef(station.id, floor.layerId));
        expect(one.worldFloors!.floors.filter(f => f.selected).map(f => f.layerId)).toEqual([floor.layerId]);
        const files = graph.nodes.filter(n => station.refs.includes(n.ref) && n.partition === floor.layerId);
        expect(one.a11y.map(a => a.slot).sort()).toEqual(files.map(n => model.nodeSlot.get(n.ref)!).sort());
        expect(one.planes.filter(p => p.wireframe)).toHaveLength(1);
        const file = model.nodeSlot.get(files[0]!.ref)!;
        expect(world.scale[file]).toBe(0);
        expect(world.position[file * 3]).toBeCloseTo(world.position[slot * 3]!);
        expect(one.scale[file]).toBeGreaterThan(0);
    });

    it('grows the live slab and edge batches beyond eight boxes and reuses the allocation', () => {
        const stats = createStats();
        const layer = new PlaneLayer(stats, { value: [] });
        const boxes = Array.from({ length: 65 }, (_, i) => ({
            kind: 'room' as const, min: [i, 0, 0] as const, max: [i + 1, 1, 1] as const, tone: 0,
        }));
        layer.set(boxes);
        const mesh = layer.group.getObjectByName('rooms') as InstancedMesh;
        expect(mesh.count).toBe(65);
        const allocated = stats.meshesCreated;
        layer.set(boxes.slice(1));
        expect(layer.group.getObjectByName('rooms')).toBe(mesh);
        expect(mesh.count).toBe(64);
        expect(stats.meshesCreated).toBe(allocated);
        layer.dispose();
    });
});
