// @vitest-environment jsdom
/** What may be brought in may be taken out again: a file of ours holds many models, and each of them is still held to one model's limit. */
import { Group, Scene } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { afterEach, describe, expect, it } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { composeRoomPalette, ROOM_TOKENS, type RoomColorRole } from '../../room/roomSeating';
import { refusalOf, triangleGlb } from '../__fixtures__/modelFiles';
import { importModel, readTwinModel, withinOnePiece } from '../importModel';
import { MODEL_LIMITS, type ModelLimits } from '../modelLimits';
import { openModel } from '../openModel';
import { slicedWriter } from './slicedWriter';
import type { TwinDocument, TwinPiece } from './twinDocument';
import { exportTwin } from './twinExport';
import type { TwinModel } from './twinModel';
import { readTwin } from './twinRead';
import { twinOfRoomDesign } from './twinRoom';

const LIMITS: ModelLimits = { ...MODEL_LIMITS };
/** Lower limits for one test, so that no large file is needed to reach them. */
const limitTo = (limits: Partial<ModelLimits>): void => { Object.assign(MODEL_LIMITS, limits); };
afterEach(() => { limitTo(LIMITS); });

const palette = composeRoomPalette(Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, '#808080'])) as Record<RoomColorRole, string>, 'light');

/** A model of `parts` parts that share one shape, as it is read from its own file. */
function modelOf(parts: number, name: string): TwinModel {
  const nodes = Array.from({ length: parts }, () => ({ mesh: 0 }));
  return readTwinModel({ data: triangleGlb({ nodes, scenes: [{ nodes: nodes.map((_, index) => index) }] }) }, { id: name.toLowerCase(), name }).model;
}
const show = (model: TwinModel): TwinPiece => ({ id: `${model.id}-1`, kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], mesh: model.id });
/** Nothing but the models: no room and no floor. */
const alone = (...models: TwinModel[]): TwinDocument => ({ name: 'Yard', levels: [], layers: [], pieces: models.map(show), models });

function twinIn(data: ArrayBuffer): TwinDocument {
  const { content } = openModel({ data });
  if (content.kind !== 'gltf') throw new Error('not a glTF');
  return readTwin(content.source).twin!;
}

describe('an office with models as large as one may be', () => {
  /** The open plan with these models in it. */
  function officeWith(models: readonly TwinModel[]): TwinDocument {
    const room = roomLayoutDesign('openPlan');
    const urlOf = ({ id }: TwinModel) => `https://files.example/${id}.glb`;
    const design = canvasRoomDesignFrom({
      ...room,
      furniture: [...room.furniture, ...models.map((model) => ({
        id: `${model.id}-1`, kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], model: { url: urlOf(model), format: 'glb', size: model.size },
      }))],
    });
    return twinOfRoomDesign(design, { name: 'Office', models: new Map(models.map((model) => [urlOf(model), model])) });
  }

  it.each<[string, string[]]>([['one', ['Tower']], ['two', ['Tower', 'Bridge']]])('regression: is exported and comes back whole, with %s of them', async (_what, names) => {
    const office = officeWith(names.map((name) => modelOf(MODEL_LIMITS.nodes, name)));
    const { data, nodes, omitted } = await exportTwin(office, { palette });
    expect(omitted).toEqual([]);
    expect(nodes).toBeGreaterThan(MODEL_LIMITS.nodes * names.length);

    const { twin, report, dispose } = await importModel({ data });
    dispose();
    expect(report.nodes).toBe(nodes);
    expect(twin!.pieces.map(({ id }) => id)).toEqual(office.pieces.map(({ id }) => id));
    // With the node that puts each at rest, and no more than that however often it goes out and in.
    const parts = names.map(() => MODEL_LIMITS.nodes + 1);
    expect(twin!.models.map((model) => model.nodes.length)).toEqual(parts);
    expect(twinIn((await exportTwin(twin!, { palette })).data).models.map((model) => model.nodes.length)).toEqual(parts);
  }, 120_000);
});

describe('one piece', () => {
  it('regression: written to a file of its own still counts as the parts it has, not the ones put around it', async () => {
    const { data } = await exportTwin(alone(modelOf(20, 'Tower')), { palette });
    limitTo({ nodes: 20 });
    const { facts } = openModel({ data });
    expect(facts.partsAsOne).toBe(20);
    expect(facts.nodes).toBeGreaterThan(20);
    expect(() => withinOnePiece(facts)).not.toThrow();
  });

  it('regression: may not be a whole office that only fits as an office', async () => {
    const { data } = await exportTwin(alone(modelOf(20, 'Tower'), modelOf(20, 'Bridge')), { palette });
    limitTo({ nodes: 20 });
    expect(twinIn(data).models).toHaveLength(2);
    expect(refusalOf(() => withinOnePiece(openModel({ data }).facts)).code).toBe('too-many-nodes');
    await expect(importModel({ data }, { asPiece: true })).rejects.toMatchObject({ code: 'too-many-nodes', detail: { limit: 20 } });
  });
});

describe('the limit for the whole file', () => {
  it('regression: refuses an export over it and names the largest models first', async () => {
    const yard = alone(modelOf(2, 'Bench'), modelOf(5, 'Shed'), modelOf(30, 'Tower'), modelOf(10, 'Bridge'));
    limitTo({ fileNodes: 40 });
    await expect(exportTwin(yard, { palette })).rejects.toMatchObject({ code: 'too-many-file-parts', detail: { limit: 40, subject: 'Tower, Bridge, Shed' } });
  });

  it('regression: holds a file that says it is ours too', async () => {
    const { data, nodes } = await exportTwin(alone(modelOf(30, 'Tower')), { palette });
    limitTo({ fileNodes: nodes });
    expect(openModel({ data }).facts.nodes).toBe(nodes);
    limitTo({ fileNodes: nodes - 1 });
    expect(refusalOf(() => openModel({ data })).code).toBe('too-many-nodes');
  });

  it('regression: does not raise the limit of any one model in it, in or out', async () => {
    const yard = alone(modelOf(5, 'Shed'), modelOf(30, 'Tower'));
    const { data } = await exportTwin(yard, { palette });
    limitTo({ nodes: 29 });
    expect(refusalOf(() => twinIn(data))).toEqual({ code: 'too-many-nodes', detail: { actual: 30, limit: 29 } });
    await expect(exportTwin(yard, { palette })).rejects.toMatchObject({ code: 'too-many-nodes', detail: { actual: 30, limit: 29 } });
    limitTo({ nodes: 30 });
    expect(twinIn(data).models).toHaveLength(2);
    await expect(exportTwin(yard, { palette })).resolves.toBeDefined();
  });
});

it('regression: a file is written a node at a time, and no further once that is cancelled', async () => {
  const stopping = new AbortController();
  let written = 0;
  const exporter = new GLTFExporter().register(slicedWriter(stopping.signal)).register(() => ({
    writeNode: () => {
      written += 1;
      if (written === 3) stopping.abort();
    },
  }));
  const scene = new Scene().add(...Array.from({ length: 50 }, () => new Group()));
  await expect(exporter.parseAsync(scene, { binary: false })).rejects.toMatchObject({ name: 'AbortError' });
  expect(written).toBe(3);
});
