import { describe, expect, it } from 'vitest';
import type { InstancedMesh } from 'three';
import { RigController } from '@builderforce/stage3d/kit';
import { WORLD_GEOMETRY } from '@builderforce/agent-world/placement';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as labels } from '../../../labels';
import { bandStrings } from '../../../surface/bands';
import { worldLayerRef } from '../../../surface/transit/worldFloor';
import { surfaceFixture } from '../../../testing';
import { PlaneLayer } from '../../../stage/planes/PlaneLayer';
import { createStats } from '../../../stage/stats';
import { toneIndex } from '../../../stage/tones';
import { homeKeyOf } from '../../../stage/rig/useRig';
import { unpackPlacement } from '../../placementWire';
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
            return unpackPlacement(task.result());
        };
        const world = draw(null);
        expect(draw(null, 'map')).toEqual(world);
        expect(world.planes.filter(p => p.kind === 'disc')).toHaveLength(1);
        const rig = new RigController();
        const home = { cx: 0, cz: 0, zoom: 1 };
        rig.setHome(home, world.rig, 1600, 800, 0, 0);
        const wideDistance = rig.currentOrbit.distance;
        rig.motionMs = 0;
        rig.resize(home, 800, 800);
        expect(rig.currentOrbit.distance).toBeGreaterThan(wideDistance);
        rig.resize(home, 360, 800);
        expect(rig.currentOrbit.distance).toBe(world.rig.view!.distance);
        const station = model.stations.stations.find(s => s.name === 'API')!;
        const slot = model.stationSlot.get(station.id)!;
        expect(world.scale[slot]).toBeGreaterThan(0);
        expect(world.planes.filter(p => p.tone === toneIndex('district')).length).toBeGreaterThan(0);
        expect(world.planes.some(p => p.tone === toneIndex('envelope') &&
            Math.abs(p.max[0] - p.min[0] - WORLD_GEOMETRY.footprint * U) < 1e-6)).toBe(true);
        expect(world.links[0]!.group.length).toBe(world.planes.filter(p => p.tone === toneIndex('district')).length);
        const split = model.stations.stations.find(s => s.component)!;
        const splitSlot = model.stationSlot.get(split.id)!;
        const componentSlot = model.stationSlot.get(split.component!.id)!;
        expect(world.worldEntries?.[splitSlot]).toBe(componentSlot);
        expect(world.scale[splitSlot]).toBe(0);
        expect(world.scale[componentSlot]).toBeGreaterThan(0);
        expect(draw('package:' + split.id).worldFloors).toEqual(draw('package:' + split.component!.id).worldFloors);
        const building = draw('package:' + station.id);
        expect(building.worldFloors!.buildingId).toBe(station.id);
        const floors = building.worldFloors!.floors;
        expect(floors.length).toBeGreaterThan(1);
        expect(building.planes.filter(p => p.wireframe)).toHaveLength(floors.length);
        const floor = floors[0]!;
        const one = draw('layer:' + worldLayerRef(station.id, floor.layerId));
        expect(one.worldFloors!.floors.filter(f => f.selected).map(f => f.layerId)).toEqual([floor.layerId]);
        expect(homeKeyOf(one)).not.toBe(homeKeyOf(building));
        expect(one.rig.view!.distance).toBeLessThan(building.rig.view!.distance);
        const files = graph.nodes.filter(n => station.refs.includes(n.ref) && n.partition === floor.layerId);
        expect(one.a11y.map(a => a.slot).sort()).toEqual(files.map(n => model.nodeSlot.get(n.ref)!).sort());
        expect(one.planes.filter(p => p.wireframe)).toHaveLength(floors.length);
        expect(one.planes.filter(p => p.dim !== undefined).length).toBeGreaterThan(0);
        const file = model.nodeSlot.get(files[0]!.ref)!;
        expect(world.scale[file]).toBe(0);
        const doorOffset = Math.hypot(world.position[file * 3]! - world.position[slot * 3]!, world.position[file * 3 + 2]! - world.position[slot * 3 + 2]!);
        expect(doorOffset / U).toBeCloseTo(WORLD_GEOMETRY.footprint / 2 + WORLD_GEOMETRY.doorClearance);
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
