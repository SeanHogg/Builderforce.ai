// @vitest-environment jsdom
/** What goes out is held to what comes in, and nothing in a file is read or written twice. */
import { describe, expect, it, vi } from 'vitest';
import { MAX_FURNITURE } from '@builderforce/creation-canvas-contract';
import { composeRoomPalette, ROOM_TOKENS, type RoomColorRole } from '../../room/roomSeating';
import { openModel, readTwin, readTwinModel } from '../__fixtures__/atOnce';
import { limitTo } from '../__fixtures__/limitTo.test-util';
import { dataUri, pngBytes, refusalOf, TRIANGLE_BYTES, triangleDocument, triangleGlb } from '../__fixtures__/modelFiles';
import { importModel } from '../importModel';
import { readGlb } from '../mesh/glbContainer';
import { gltfSource, type GltfObject } from '../mesh/gltfDocument';
import { gltfJson } from '../mesh/gltfTriangles';
import { largestNames, type ModelLimits } from '../modelLimits';
import type { TwinDocument } from './twinDocument';
import { exportTwin } from './twinExport';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION } from './twinFile';
import type { TwinModel } from './twinModel';

const palette = composeRoomPalette(Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, '#808080'])) as Record<RoomColorRole, string>, 'light');
const read = (extra: GltfObject, name = 'Model') => readTwinModel({ data: triangleGlb(extra) }, { id: name.toLowerCase(), name });
/** Nothing but the models, each shown once. */
const yardOf = (...models: TwinModel[]): TwinDocument => ({
  name: 'Yard', levels: [], layers: [], models,
  pieces: models.map(({ id }) => ({ id: `${id}-1`, kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], mesh: id })),
});
const triangle = { attributes: { POSITION: 0 } };
/** A model painted with pictures of these sizes. */
const painted = (...sides: number[]): GltfObject => ({
  meshes: [{ primitives: sides.map((_, material) => ({ ...triangle, material })) }],
  materials: sides.map((_, index) => ({ pbrMetallicRoughness: { baseColorTexture: { index } } })),
  textures: sides.map((_, source) => ({ source })), images: sides.map((side) => ({ uri: dataUri(pngBytes(side, side), 'image/png') })),
});
const sign = (name: string, side: number): TwinModel => read(painted(side), name).model;

describe('a file is refused before it is written when it could not be opened again', () => {
  const signs = () => yardOf(sign('Plate', 32), sign('Banner', 64), sign('Poster', 48));
  const tower = () => yardOf(read({ nodes: [{ mesh: 0 }, { mesh: 0 }, { mesh: 0 }], scenes: [{ nodes: [0, 1, 2] }] }, 'Tower').model);
  // A piece, its body, the node that puts the model at rest, and the model's own four.
  const mast = () => yardOf(read({ nodes: [{ children: [1] }, { children: [2] }, { children: [3] }, { mesh: 0 }] }, 'Mast').model);

  it.each<[string, () => TwinDocument, keyof ModelLimits, number, object]>([
    ['the size of its pictures', signs, 'filePixels', 32 ** 2 + 64 ** 2 + 48 ** 2, { code: 'file-pictures-too-large', detail: { actual: 64, subject: 'Banner, Poster, Plate' } }],
    ['the number of its pictures', signs, 'fileImages', 3, { code: 'too-many-pictures', detail: { actual: 3, limit: 2 } }],
    ['the vertices it places', tower, 'vertices', 9, { code: 'too-many-file-triangles', detail: { subject: 'Tower' } }],
    ['the triangles it draws', tower, 'triangles', 3, { code: 'too-many-file-triangles', detail: { actual: 3, limit: 2, subject: 'Tower' } }],
    ['how deep it is', mast, 'fileDepth', 7, { code: 'too-deep', detail: { actual: 7, limit: 6 } }],
  ])('regression: for %s; at the limit it goes out and comes in', async (_what, make, limit, most, refusal) => {
    const twin = make();
    limitTo({ [limit]: most });
    const { data } = await exportTwin(twin, { palette });
    expect(() => openModel({ data })).not.toThrow();
    limitTo({ [limit]: most - 1 });
    await expect(exportTwin(twin, { palette })).rejects.toMatchObject(refusal);
    // The import holds the same file to the same number.
    expect(refusalOf(() => openModel({ data })).code).toBeDefined();
  });

  it('regression: a picture shown in two ways counts twice in an office too, going out, coming in and for what is left out', async () => {
    const side = 64;
    const info = { index: 0 };
    const { model } = read({ ...painted(side), materials: [{ pbrMetallicRoughness: { baseColorTexture: info, metallicRoughnessTexture: info } }] }, 'Sign');
    const yard = yardOf(model, read({}, 'Tower').model);
    limitTo({ filePixels: 2 * side * side });
    const { data } = await exportTwin(yard, { palette });
    expect(openModel({ data }).facts.pixels).toBe(2 * side * side);
    limitTo({ filePixels: 2 * side * side - 1 });
    await expect(exportTwin(yard, { palette })).rejects.toMatchObject({ code: 'file-pictures-too-large' });
    expect(refusalOf(() => openModel({ data })).code).toBe('texture-too-large');
    expect(openModel({ data }, { leaveOut: true }).left).toEqual(['Sign']);
  });

  it('names no model that has none of what is too much', () => {
    expect(largestNames([{ name: 'Plain', size: 0 }, { name: 'Small', size: 1 }, { name: 'Big', size: 9 }])).toBe('Big, Small');
  });
});

describe('a model read for a file', () => {
  it('regression: a list two shapes use is read once, kept once and written once', async () => {
    const values = vi.spyOn(DataView.prototype, 'getFloat32');
    const { model } = read({ meshes: [{ primitives: [triangle, triangle, triangle] }] });
    expect(values).toHaveBeenCalledTimes(9);
    values.mockRestore();
    expect(model.meshes).toHaveLength(3);
    expect(new Set(model.meshes.map(({ positions }) => positions)).size).toBe(1);
    const { data } = await exportTwin(yardOf(model), { palette });
    expect(gltfJson(readGlb(data)!.json)!.accessors).toHaveLength(1);
  });

  it('regression: a list morph targets change is not shared', () => {
    const { model } = read({
      meshes: [{ primitives: [{ ...triangle, targets: [{ POSITION: 0 }] }] }], nodes: [{ mesh: 0 }, { mesh: 0, weights: [1] }], scenes: [{ nodes: [0, 1] }],
    });
    expect(model.meshes.map(({ positions }) => positions[7])).toEqual([2, 4]);
  });

  it('regression: a picture it lists twice is kept once', () => {
    const { model } = read(painted(8, 8));
    expect(model.images).toHaveLength(1);
    expect(model.materials.map(({ textures }) => textures.color?.image)).toEqual([0, 0]);
  });

  it('regression: says so when the colours of copies are not kept', () => {
    const list = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
    const copies = (attributes: GltfObject) => read({ accessors: [list, list], nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes } } }] });
    expect(copies({ TRANSLATION: 1 }).report.warnings).toEqual([]);
    expect(copies({ TRANSLATION: 1, _COLOR_0: 1 }).report.warnings).toEqual(['material-simplified']);
  });
});

describe('an office read from a file', () => {
  /** An office with so many models, each one triangle. */
  const office = (count: number): GltfObject => triangleDocument({
    nodes: [
      ...Array.from({ length: count }, (_, at) => ({ children: [count + at], extras: { [TWIN_EXTRAS]: { model: `m${at}` } } })),
      ...Array.from({ length: count }, () => ({ mesh: 0 })),
    ],
    scenes: [{
      nodes: Array.from({ length: count }, (_, at) => at),
      extras: { [TWIN_EXTRAS]: { format: TWIN_FORMAT, version: TWIN_VERSION, models: Array.from({ length: count }, (_, at) => ({ id: `m${at}` })) } },
    }],
  });

  it('regression: looks the lists of the file up once, for no more models than a room has pieces', () => {
    const { meshes, ...document } = office(MAX_FURNITURE + 1);
    const looked = vi.fn(() => meshes);
    const source = gltfSource(Object.defineProperty(document, 'meshes', { get: looked }), TRIANGLE_BYTES);
    expect(readTwin(source).twin!.models).toHaveLength(MAX_FURNITURE);
    expect(looked).toHaveBeenCalledTimes(1);
  });

  it('regression: is not read at all when the file is to stand as one piece', async () => {
    const { data } = await exportTwin(yardOf(read({}, 'Tower').model), { palette });
    const numbers = vi.spyOn(DataView.prototype, 'getFloat32');
    const piece = await importModel({ data }, { asPiece: true });
    expect(numbers).not.toHaveBeenCalled();
    expect(piece.twin).toBeNull();
    const whole = await importModel({ data });
    expect(numbers).toHaveBeenCalled();
    numbers.mockRestore();
    expect(whole.twin!.models).toHaveLength(1);
    piece.dispose();
    whole.dispose();
  });
});
