import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as labels } from '../../../labels';
import { bandStrings } from '../../../surface/bands';
import { worldLayerRef } from '../../../surface/transit/worldFloor';
import { surfaceFixture } from '../../../testing';
import { PALETTE_SIZE, WORLD_TONE_ORDER, toneIndex, worldToneIndex } from '../../../stage/tones';
import { packPlacement, unpackPlacement } from '../../placementWire';
import { ComputeStore } from '../../store';
import { placement } from '../stage';
import { stageModelOf } from '../stageModel';
import { worldPlaneTone } from './world';

const setup = () => {
    const store = new ComputeStore();
    const graph = surfaceFixture();
    store.adopt(1, graph);
    const model = stageModelOf(store, 1, bandStrings(labels));
    const draw = (drill: string | null) => {
        const task = placement(store, { graph: 1, generation: model.marks.generation, camera: 'world',
            drill, viewportBand: 4, pins: [], pathId: null, unfolded: null, lod: 0 });
        while (!task.step()) { /* drain the real worker task */ }
        return unpackPlacement(task.result());
    };
    return { model, draw };
};

describe('worldPlaneTone', () => {
    it('resolves a layout token to the mark-palette tone that reads it, by name, or an alias', () => {
        expect(worldPlaneTone('--stage-envelope')).toBe(toneIndex('envelope'));
        expect(worldPlaneTone('--stage-accent')).toBe(toneIndex('worldAccent'));
        expect(worldPlaneTone('--stage-border')).toBe(toneIndex('border'));
        expect(worldPlaneTone('--bf-danger')).toBe(toneIndex('errorText'));
        expect(worldPlaneTone('--stage-nothing')).toBe(toneIndex('room'));
    });

    it('names a site or agent colour as a World tone past the mark palette, never a palette slot', () => {
        expect(worldPlaneTone('--stage-site-1')).toBe(worldToneIndex('site1'));
        expect(worldPlaneTone('--stage-site-6')).toBe(worldToneIndex('site6'));
        expect(worldPlaneTone('--stage-agent-2')).toBe(worldToneIndex('agent2'));
        expect(worldPlaneTone('--stage-site-1')).toBe(PALETTE_SIZE + WORLD_TONE_ORDER.indexOf('site1'));
    });
});

describe('regression: code-city storeys, roofs and the interior match the mockup', () => {
    it('outlines every storey body in the border tone and roofs buildings in their site tone', () => {
        const { draw } = setup();
        const world = draw(null);
        const outlined = world.planes.filter(p => p.tone === toneIndex('envelope') && p.edge === toneIndex('border'));
        expect(outlined.length).toBeGreaterThan(0);
        expect(world.planes.some(p => p.tone === worldToneIndex('site1'))).toBe(true);
        expect(world.planes.some(p => p.tone === toneIndex('worldAccent'))).toBe(false);
    });

    it('dims the floors other than the selected one (none wireframe but the glass) and carries each floor\'s files', () => {
        const { model, draw } = setup();
        const station = model.stations.stations.find(s => s.name === 'API')!;
        const building = draw('package:' + station.id);
        expect(building.planes.some(p => p.dim !== undefined)).toBe(false);
        const floors = building.worldFloors!.floors;
        expect(floors.every(f => (f.files?.length ?? 0) > 0)).toBe(true);
        const one = draw('layer:' + worldLayerRef(station.id, floors[0]!.layerId));
        const dimmed = one.planes.filter(p => p.dim !== undefined);
        expect(dimmed.length).toBeGreaterThan(0);
        expect(new Set(dimmed.map(p => p.dim))).toEqual(new Set([0.12]));
        expect(dimmed.filter(p => !p.wireframe).every(p => p.tone !== toneIndex('grid'))).toBe(true);
    });

    it('carries a storey tint and a dim through the worker transfer', () => {
        const { draw } = setup();
        const city = draw(null);
        const extra = [
            { ...city.planes[0]!, tint: { tone: toneIndex('errorText'), strength: 0.45, pulse: true } },
            { ...city.planes[0]!, tint: { tone: toneIndex('worldAccent'), strength: 0.6, pulse: false }, dim: 0.12 },
        ];
        const scene = { ...city, planes: [...city.planes, ...extra] };
        expect(unpackPlacement(packPlacement(scene))).toEqual(scene);
    });
});
