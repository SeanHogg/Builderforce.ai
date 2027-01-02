/** regression: a city people moved parts of is laid out by the worker as it is on the page's own thread, with each part where they put it. */
import { expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as labels } from '../labels';
import { bandStrings } from '../surface/bands';
import { surfaceFixture } from '../testing';
import { streamGraph } from './loader';
import { unpackPlacement, type WirePlacement } from './placementWire';
import type { WorkerOut } from './protocol';
import { PLACEMENTS } from './tasks/placement';
import { U } from './tasks/placement/levelGeometry';
import { cityThingId, type CityMoves, type PlacementReq } from './tasks/placement/request';
import { buildStageModel } from './tasks/stageModel';
import { flush, overTheWire } from './testKit';
import { createWorkerHost } from './workerHost';

const graph = surfaceFixture(), strings = bandStrings(labels), { rootId } = graph.scope;
const request = (moved?: CityMoves): PlacementReq => ({
    graph: 1, generation: buildStageModel(graph, strings).marks.generation, camera: 'world', viewportBand: 2, drill: null, unfolded: null, pathId: null, lod: 0,
    model: { strings }, ...(moved && { moved }),
});

function onThePage(req: PlacementReq) {
    const task = PLACEMENTS.world(graph, buildStageModel(graph, strings), req);
    while (!task.step()) { /* complete the placement */ }
    return task.result();
}

/** Through the worker's own loop, with everything that goes in and comes out cloned and handed over as it is between threads. */
async function inTheWorker(req: PlacementReq) {
    const replies: WorkerOut[] = [];
    const host = createWorkerHost({ reply: (message, transfer) => { replies.push(overTheWire(message, transfer)); }, tick: () => new Promise((resolve) => { setTimeout(resolve, 0); }) });
    await streamGraph({ id: 1, graph, live: true }, (message, transfer) => { host.handle(overTheWire(message, transfer)); return true; });
    host.handle(overTheWire({ type: 'run', id: 7, graph: 1, kind: 'placement', req }));
    await flush();
    const [answer] = replies;
    if (answer?.type !== 'done') throw new Error(`the worker did not answer: ${JSON.stringify(answer)}`);
    return unpackPlacement(answer.raw as WirePlacement);
}

it('regression: the worker and the page agree on a city whose HQ, district and building were moved', async () => {
    const still = onThePage(request()), idOf = (kind: 'district' | 'building') => {
        const own = cityThingId(kind, rootId, ''), found = still.cityGround?.filter(({ id }) => id.startsWith(own)).at(-1);
        if (!found) throw new Error(`the fixture's city has no ${kind}`);
        return found.id.slice(own.length);
    };
    const district = idOf('district'), building = idOf('building');
    const req = request({ hq: [30, 12], districts: [[district, [-60, 40]]], buildings: [[building, [70, -30]]] });
    const page = onThePage(req), worker = await inTheWorker(req);

    expect(worker).toEqual(page);
    expect(worker.cacheKey).not.toBe(still.cacheKey);
    const at = (kind: 'district' | 'building', id: string) => worker.cityGround!.find((part) => part.id === cityThingId(kind, rootId, id))!;
    expect(at('district', district).x).toBeCloseTo(-60);
    expect(at('district', district).z).toBeCloseTo(40);
    expect(at('building', building).x).toBeCloseTo(70);
    expect(at('building', building).z).toBeCloseTo(-30);
    const plaza = worker.planes.find(({ kind }) => kind === 'disc')!;
    expect([(plaza.min[0] + plaza.max[0]) / 2 / U, (plaza.min[2] + plaza.max[2]) / 2 / U]).toEqual([expect.closeTo(30), expect.closeTo(12)]);
});

it('and on one nobody moved', async () => {
    expect(await inTheWorker(request())).toEqual(onThePage(request()));
});
