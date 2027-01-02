import { expect, it } from 'vitest';
import { surfaceFixture } from '../testing';
import { PLACEMENTS } from './tasks/placement';
import { buildStageModel } from './tasks/stageModel';
import { packPlacement, unpackPlacement } from './placementWire';
import { overTheWire } from './testKit';

it('regression: a city and its optional plane styles survive the worker transfer', () => {
    const graph = surfaceFixture();
    const model = buildStageModel(graph);
    const task = PLACEMENTS.world(graph, model, { graph: 1, generation: model.marks.generation,
        camera: 'world', viewportBand: 2, drill: null, unfolded: null, pathId: null, lod: 0 });
    while (!task.step()) { /* complete the placement */ }
    const city = task.result();
    const planes = [...city.planes, { ...city.planes[0]!, edge: 0, wireframe: false }, { ...city.planes[0]!, wireframe: true }];
    const scene = { ...city, planes };
    const packed = packPlacement(scene);
    expect(packed.planes).toBeInstanceOf(Float64Array);
    const transferred = structuredClone(packed, { transfer: [(packed.planes as Float64Array).buffer as ArrayBuffer] });
    expect(unpackPlacement(transferred).planes).toEqual(scene.planes);
    expect(unpackPlacement(packPlacement(scene))).toEqual(scene);
    expect(unpackPlacement(packPlacement({ ...city, planes: [] })).planes).toEqual([]);
});

it('regression: the ground of the city and the marks of a level come back whole, and nothing is sent twice', () => {
    const graph = surfaceFixture();
    const model = buildStageModel(graph);
    const task = PLACEMENTS.world(graph, model, { graph: 1, generation: model.marks.generation,
        camera: 'world', viewportBand: 2, drill: null, unfolded: null, pathId: null, lod: 0 });
    while (!task.step()) { /* complete the placement */ }
    const mark = { slot: 4, key: 'st:orders', name: 'orders', kind: 'component', form: 'box', w: 3.6, d: 3.6, h: 2.5, files: 7, minis: 0 };
    const scene = { ...task.result(), level: { level: 'world' as const, ref: null, name: '', children: [mark], total: 1, notOnMap: { stations: 0, files: 0, examples: [] } },
        cityGround: [
            { id: 'district:repo/src', name: 'src', x: -25, z: -8, w: 16, d: 16 },
            { id: 'building:repo/orders', name: 'orders', x: -28, z: -11, w: 3.6, d: 3.6, district: 'district:repo/src', key: 'st:orders' },
            { id: 'building:repo/bills', name: 'Bills', x: -21, z: -11, w: 3.6, d: 3.6, district: 'district:repo/src' },
        ] };
    const packed = packPlacement(scene);
    expect(unpackPlacement(overTheWire(packed))).toEqual(scene);
    expect(packed.cityGround!.ids).toEqual(['district:repo/src', 'building:repo/orders', 'bills']);
    expect(packed.cityGround!.names).toEqual(['src', null, 'Bills']);
    expect(packed.level!.numbers).toBeInstanceOf(Float64Array);
});
