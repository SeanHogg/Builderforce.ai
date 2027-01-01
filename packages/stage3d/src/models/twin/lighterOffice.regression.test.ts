// @vitest-environment jsdom
/** An office that is over a limit opens without the models that make it so, and says which; its layout is never lost for one of them. */
import { expect, it } from 'vitest';
import { MAX_FURNITURE } from '@builderforce/creation-canvas-contract';
import { composeRoomPalette, ROOM_TOKENS, type RoomColorRole } from '../../room/roomSeating';
import { openModel, readTwin, readTwinModel } from '../__fixtures__/atOnce';
import { limitTo } from '../__fixtures__/limitTo.test-util';
import { dataUri, pngBytes, refusalOf, triangleGlb } from '../__fixtures__/modelFiles';
import { importModel, withinOnePiece } from '../importModel';
import type { GltfObject } from '../mesh/gltfDocument';
import { STEP_ITEMS } from '../mesh/steps';
import { openModelSteps } from '../openModel';
import type { TwinDocument } from './twinDocument';
import { exportTwin } from './twinExport';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION } from './twinFile';
import type { TwinModel } from './twinModel';

const palette = composeRoomPalette(Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, '#808080'])) as Record<RoomColorRole, string>, 'light');

/** A model of so many parts, painted with one picture of this side. */
function modelOf(name: string, parts: number, side: number): TwinModel {
  const nodes = Array.from({ length: parts }, () => ({ mesh: 0 }));
  return readTwinModel({
    data: triangleGlb({
      nodes, scenes: [{ nodes: nodes.map((_, index) => index) }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      textures: [{ source: 0 }], images: [{ uri: dataUri(pngBytes(side, side), 'image/png') }],
    }),
  }, { id: name.toLowerCase(), name }).model;
}

/** An office with a desk and each of these models. */
async function officeFile(...models: TwinModel[]): Promise<ArrayBuffer> {
  const place = { position: [0, 0, 0], yaw: 0, scale: [1, 1, 1] } as const;
  const twin: TwinDocument = {
    name: 'Office', levels: [], layers: [], models,
    pieces: [{ id: 'desk', kind: 'desk', ...place }, ...models.map(({ id }) => ({ id: `${id}-1`, kind: 'model' as const, ...place, mesh: id }))] as TwinDocument['pieces'],
  };
  return (await exportTwin(twin, { palette })).data;
}
const yard = () => officeFile(modelOf('Shed', 2, 16), modelOf('Tower', 30, 24), modelOf('Banner', 1, 64));

function lighter(data: ArrayBuffer): { left: string[]; twin: TwinDocument } {
  const { content, left } = openModel({ data }, { leaveOut: true });
  if (content.kind !== 'gltf') throw new Error('not a glTF');
  return { left, twin: readTwin(content.source).twin! };
}

it('regression: the models that are too much are named, and every piece keeps its place', async () => {
  const data = await yard();
  // More parts than one model may have, and a picture too many for the file.
  limitTo({ nodes: 20, filePixels: 64 * 64 });
  const { left, twin } = lighter(data);
  expect([...left].sort()).toEqual(['Banner', 'Tower']);
  expect(twin.models.map(({ name }) => name)).toEqual(['Shed']);
  expect(twin.models[0]!.images).toHaveLength(1);
  expect(twin.pieces.map(({ id, mesh }) => [id, mesh])).toEqual([['desk', undefined], ['shed-1', 'shed'], ['tower-1', undefined], ['banner-1', undefined]]);
});

it('regression: one within its limits is opened whole', async () => {
  const { left, twin } = lighter(await yard());
  expect(left).toEqual([]);
  expect(twin.models).toHaveLength(3);
});

it('regression: is told of in the report, and may not stand as one piece instead', async () => {
  const plain = ({ images: _images, materials, ...model }: TwinModel): TwinModel => ({ ...model, images: [], materials: materials.map((material) => ({ ...material, textures: {} })) });
  const data = await officeFile(plain(modelOf('Shed', 2, 16)), plain(modelOf('Tower', 30, 16)));
  limitTo({ nodes: 20 });
  const { report, twin, dispose } = await importModel({ data });
  dispose();
  expect(report.left).toEqual(['Tower']);
  expect(twin!.pieces).toHaveLength(3);
  expect(refusalOf(() => withinOnePiece(report)).code).toBe('too-many-nodes');
  await expect(importModel({ data }, { asPiece: true })).rejects.toMatchObject({ code: 'too-many-nodes' });
});

const LISTED = { componentType: 5126, count: 3, type: 'VEC3', bufferView: 0 };
/** An office with a body for each of these models, all showing one mesh. */
function bodiesOf(ids: readonly string[], mesh: GltfObject, accessors: GltfObject[]): ArrayBuffer {
  const marked = (extras: GltfObject) => ({ extras: { [TWIN_EXTRAS]: extras } });
  return triangleGlb({
    accessors, meshes: [mesh], nodes: ids.flatMap((model, at) => [{ ...marked({ model }), children: [2 * at + 1] }, { mesh: 0 }]),
    scenes: [{ nodes: ids.map((_, at) => 2 * at), ...marked({ format: TWIN_FORMAT, version: TWIN_VERSION, name: 'Yard', levels: [], layers: [], models: ids.map((id) => ({ id, name: id })) }) }],
  });
}

it('regression: one whose models are each read by themselves is held to what that reads, not to what the file lists', () => {
  // The list has nine numbers, and is read for each of the three.
  const data = bodiesOf(['a', 'b', 'c'], { primitives: [{ attributes: { POSITION: 0 } }] }, [LISTED]);
  limitTo({ numbers: 18 });
  const { left, twin } = lighter(data);
  expect(left).toHaveLength(1);
  expect(twin.models).toHaveLength(2);
});

it('regression: what many models share is looked through once', () => {
  const parts = 8;
  const lists = parts * STEP_ITEMS;
  const names = Array.from({ length: lists }, (_, at) => [`_${at}`, at + 1]);
  const mesh = { primitives: [{ attributes: { POSITION: 0, ...Object.fromEntries(names) } }] };
  const accessors = [LISTED, ...names.map(() => ({ ...LISTED, count: 0 }))];
  const stops = (models: number): number => {
    const data = bodiesOf(Array.from({ length: models }, (_, at) => `m${at}`), mesh, accessors);
    limitTo({ triangles: models - 1 });
    return stopsOf(data);
  };
  // Looking through the lists again for each of twenty more would stop at every part of them again.
  expect(stops(40) - stops(20)).toBeLessThan(parts * 20);
});

/** How often the walk stops on its way: once for each part of it. */
function stopsOf(data: ArrayBuffer): number {
  const steps = openModelSteps({ data }, { leaveOut: true });
  let count = 0;
  while (!steps.next().done) count += 1;
  return count;
}

it('regression: a mesh is looked through once, whichever others are shown with it', () => {
  const parts = 8;
  const perMesh = parts * STEP_ITEMS;
  const marked = (extras: GltfObject) => ({ extras: { [TWIN_EXTRAS]: extras } });
  const primitive = { attributes: { POSITION: 0 } };
  /** Each model shows the long mesh, and one of its own. */
  const stops = (models: number): number => {
    const ids = Array.from({ length: models }, (_, at) => `m${at}`);
    limitTo({ triangles: models * (perMesh + 1) - 1, nodes: 2 * perMesh, fileNodes: 4 * models * perMesh, listed: 1_000_000 });
    return stopsOf(triangleGlb({
      meshes: [{ primitives: Array.from({ length: perMesh }, () => primitive) }, ...ids.map(() => ({ primitives: [primitive] }))],
      nodes: ids.flatMap((model, at) => [{ ...marked({ model }), children: [3 * at + 1, 3 * at + 2] }, { mesh: 0 }, { mesh: at + 1 }]),
      scenes: [{ nodes: ids.map((_, at) => 3 * at), ...marked({ format: TWIN_FORMAT, version: TWIN_VERSION, models: ids.map((id) => ({ id })) }) }],
    }));
  };
  expect(stops(20) - stops(10)).toBeLessThan(parts * 10);
});

it('regression: only what is drawn and taken from it counts for what a model reads', () => {
  const unread = { ...LISTED, count: 1_000 };
  const mesh = { primitives: [{ attributes: { POSITION: 0, _HEAT: 1 } }, { mode: 1, attributes: { POSITION: 1 } }] };
  const data = bodiesOf(['a', 'b', 'c'], mesh, [LISTED, unread]);
  limitTo({ numbers: 18 });
  expect(lighter(data).left).toHaveLength(1);
});

it('regression: looks into no more models than a room has pieces', () => {
  const ids = Array.from({ length: MAX_FURNITURE + 5 }, (_, at) => `m${at}`);
  const data = bodiesOf(ids, { primitives: [{ attributes: { POSITION: 0 } }] }, [LISTED]);
  limitTo({ triangles: MAX_FURNITURE + 4 });
  const { left, twin } = lighter(data);
  expect(left).toHaveLength(5);
  expect(twin.models).toHaveLength(MAX_FURNITURE);
});

it('regression: a picture is drawn as sharply as its file says, also after an export', async () => {
  const sharp = 9_728;
  const { model } = readTwinModel({
    data: triangleGlb({
      images: [{ uri: dataUri(pngBytes(8, 8), 'image/png') }], samplers: [{ magFilter: sharp, minFilter: sharp }], textures: [{ source: 0, sampler: 0 }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    }),
  }, { id: 'sign', name: 'Sign' });
  const { twin } = lighter(await officeFile(model));
  for (const { materials } of [model, twin.models[0]!]) expect(materials[0]!.textures.color).toMatchObject({ filter: [sharp, sharp] });
});

it('is refused when it is too much without any model, or is no office', async () => {
  const data = await yard();
  limitTo({ triangles: 2 });
  expect(refusalOf(() => openModel({ data }, { leaveOut: true })).code).toBe('too-many-triangles');
  limitTo({ triangles: 1_000_000, nodes: 2 });
  const nodes = Array.from({ length: 3 }, () => ({ mesh: 0 }));
  expect(refusalOf(() => openModel({ data: triangleGlb({ nodes, scenes: [{ nodes: [0, 1, 2] }] }) }, { leaveOut: true })).code).toBe('too-many-nodes');
});
