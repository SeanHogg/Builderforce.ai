import { expect, it } from 'vitest';
import { surfaceFixture } from '../testing';
import { PLACEMENTS } from './tasks/placement';
import { buildStageModel } from './tasks/stageModel';
import { packPlacement, unpackPlacement } from './placementWire';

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
