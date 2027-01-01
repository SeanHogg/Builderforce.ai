/** What a loader would do with a file is counted before it is given one, and the file it is given holds nothing that was not counted. */
import { describe, expect, it } from 'vitest';
import { openModel, readTwinModel } from './__fixtures__/atOnce';
import { limitTo } from './__fixtures__/limitTo.test-util';
import { dataUri, figureGlb, pngBytes, refusalOf, triangleDocument, triangleGlb } from './__fixtures__/modelFiles';
import { packedDocument } from './__fixtures__/packedFile';
import { importModel } from './importModel';
import { writeGlb } from './mesh/glbContainer';
import type { GltfObject } from './mesh/gltfDocument';
import { MODEL_LIMITS } from './modelLimits';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION } from './twin/twinFile';

const open = (data: ArrayBuffer) => openModel({ data });
const refused = (data: ArrayBuffer) => refusalOf(() => open(data));
const list = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
const many = (count: number, make: (index: number) => GltfObject): GltfObject[] => Array.from({ length: count }, (_, index) => make(index));

describe('the lists of a model', () => {
  it('regression: a sparse one changes no more entries than it has', () => {
    const sparse = (count: unknown) => triangleGlb({
      accessors: [list, { ...list, sparse: { count, indices: { bufferView: 0, componentType: 5121 }, values: { bufferView: 0 } } }],
    });
    expect(open(sparse(3)).facts.triangles).toBe(1);
    for (const count of [4, 2 ** 31, undefined, 'many']) expect(refused(sparse(count)).code).toBe('malformed');
  });

  it('regression: a part several of them lie in goes in once, and no more of it than they take', () => {
    const byteLength = 10_000;
    const document = packedDocument(writeGlb(triangleDocument({
      buffers: [{ byteLength }], bufferViews: many(5, () => ({ buffer: 0, byteLength })), accessors: many(5, (bufferView) => ({ ...list, bufferView })),
      meshes: [{ primitives: many(5, (index) => ({ attributes: { POSITION: index } })) }],
    }), new Uint8Array(byteLength)));
    expect(document.accessors).toHaveLength(5);
    expect(document.bufferViews).toEqual([{ buffer: 0, byteOffset: 0, byteLength: 36 }]);
  });

  it('regression: one that does not lie in the file is refused, in the room and for an export', async () => {
    const outside = { bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 30, byteLength: 36 }], accessors: [list, { ...list, bufferView: 1 }] };
    const data = triangleGlb({ ...outside, meshes: [{ primitives: [{ attributes: { POSITION: 1 } }] }] });
    await expect(importModel({ data })).rejects.toMatchObject({ code: 'malformed' });
    expect(refusalOf(() => readTwinModel({ data }, { id: 'm', name: '' })).code).toBe('malformed');
    // One that nothing uses is not looked at.
    (await importModel({ data: triangleGlb(outside) })).dispose();
  });
});

describe('skeletons', () => {
  it('a sound one opens, and stands as its joints hold it', async () => {
    const { report, dispose } = await importModel({ data: figureGlb() });
    dispose();
    expect(report.size).toEqual([1, 7, 0.5]);
  });

  const unweighted = { meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] };
  it.each<[string, GltfObject]>([
    ['a joint that does not exist', { skins: [{ joints: [1, 9] }] }],
    ['a joint listed twice', { skins: [{ joints: [1, 1] }] }],
    ['a joint outside the scene', { scenes: [{ nodes: [0, 1] }] }],
    ['no joints', { skins: [{}] }],
    ['no such skeleton', { skins: [] }],
    ['fewer matrices than joints', { skins: [{ joints: [1, 2], inverseBindMatrices: 1 }] }],
    ['a shape that does not say what it follows', unweighted],
  ])('regression: one with %s is refused before anything is built', (_what, extra) => {
    expect(refused(figureGlb(extra)).code).toBe('malformed');
  });

  it('regression: a vertex that follows a joint there is not is refused, in the room and for an export', async () => {
    const data = figureGlb({}, 5);
    await expect(importModel({ data })).rejects.toMatchObject({ code: 'malformed' });
    expect(refusalOf(() => readTwinModel({ data }, { id: 'm', name: '' })).code).toBe('malformed');
  });

  it('regression: joints are counted for each shape that hangs on them', () => {
    const figures = figureGlb({ nodes: [{ mesh: 0, skin: 0 }, {}, {}, { mesh: 0, skin: 0 }], scenes: [{ nodes: [0, 1, 2, 3] }] });
    limitTo({ joints: 4 });
    expect(open(figures).facts.triangles).toBe(2);
    limitTo({ joints: 3 });
    expect(refused(figures)).toEqual({ code: 'too-many-joints', detail: { actual: 4, limit: 3 } });
  });

  it('regression: a shape shown on a skeleton and without one is two to the loader', async () => {
    const data = figureGlb({ nodes: [{ mesh: 0, skin: 0 }, {}, {}, { name: 'Statue', mesh: 0 }], scenes: [{ nodes: [0, 1, 2, 3] }] });
    const document = packedDocument(data);
    expect((document.nodes as GltfObject[]).map(({ mesh, skin }) => [mesh, skin])).toEqual([[0, 0], [undefined, undefined], [undefined, undefined], [1, undefined]]);
    (await importModel({ data })).dispose();
  });
});

describe('the pictures of a model', () => {
  const { texture } = MODEL_LIMITS;
  const picture = { uri: dataUri(pngBytes(texture, texture), 'image/png') };

  /** The one picture, shown by a material for each of these textures. */
  const shown = (samplers: GltfObject[], textures: GltfObject[], use = (index: number): GltfObject => ({ pbrMetallicRoughness: { baseColorTexture: { index } } })) =>
    triangleGlb({ images: [picture], samplers, textures, materials: textures.map((_, index) => use(index)) });

  it('regression: one that repeats in several ways is kept in memory once for each', () => {
    const wraps = [10_497, 33_071, 33_648];
    const repeated = (ways: number) => shown(wraps.slice(0, ways).map((wrapS) => ({ wrapS })), many(6, (index) => ({ source: 0, sampler: index % ways })));
    limitTo({ pixels: 2 * texture * texture });
    expect(open(repeated(2)).facts.textures).toBe(1);
    expect(refused(repeated(3))).toMatchObject({ code: 'texture-too-large', detail: { actual: texture } });
  });

  it('regression: a way that is only written out is the usual one', () => {
    limitTo({ pixels: texture * texture });
    const usual = { wrapS: 10_497, wrapT: 10_497, magFilter: 9_729, minFilter: 9_987 };
    expect(open(shown([usual, {}], [{ source: 0 }, { source: 0, sampler: 0 }, { source: 0, sampler: 1 }])).facts.textures).toBe(1);
  });

  it('regression: one shown as colours and as numbers is kept twice', () => {
    const both = (index: number): GltfObject => ({ emissiveTexture: { index }, normalTexture: { index } });
    limitTo({ pixels: 2 * texture * texture });
    expect(open(shown([], [{ source: 0 }], both)).facts.pixels).toBe(2 * texture * texture);
    limitTo({ pixels: 2 * texture * texture - 1 });
    expect(refused(shown([], [{ source: 0 }], both)).code).toBe('texture-too-large');
  });

  it('regression: one the file lists often is judged as often, and takes the memory of one for each way it is shown', () => {
    const pixels = 8 * 8;
    const listed = (count: number, extra: GltfObject = {}) => ({ data: triangleGlb({ images: many(count, () => ({ uri: dataUri(pngBytes(8, 8), 'image/png') })), ...extra }) });
    const as = { stored: true, asPiece: true };
    expect(openModel(listed(3), as).facts.pixels).toBe(pixels);
    const ways = {
      samplers: [{ wrapS: 33_071 }, { wrapS: 33_648 }], textures: many(2, (at) => ({ source: at, sampler: at })),
      materials: many(2, (index) => ({ pbrMetallicRoughness: { baseColorTexture: { index } } })),
    };
    expect(openModel(listed(2, ways), as).facts.pixels).toBe(2 * pixels);
    limitTo({ pixels: 2 * pixels });
    expect(refused(listed(3).data).code).toBe('texture-too-large');
  });

  it('a model with thirty-two pictures of 2,048 opens', () => {
    expect(open(triangleGlb({ images: many(32, () => ({ uri: dataUri(pngBytes(2_048, 2_048), 'image/png') })) })).facts.textures).toBe(32);
  });

  it('regression: one the file lists often is given to the loader once, in the file itself', () => {
    const document = packedDocument(triangleGlb({
      images: many(50, () => ({ uri: dataUri(pngBytes(8, 8), 'image/png') })), textures: many(50, (source) => ({ source, name: 'Brick' })),
      materials: many(50, (index) => ({ emissiveTexture: { index } })),
      meshes: [{ primitives: many(50, (material) => ({ attributes: { POSITION: 0 }, material })) }],
    }));
    expect(document.images).toEqual([{ bufferView: 1, mimeType: 'image/png' }]);
    expect((document.textures as GltfObject[]).every(({ source }) => source === 0)).toBe(true);
    expect((document.bufferViews as GltfObject[])[1]).toMatchObject({ byteLength: 28 });
  });
});

describe('the document the loader is given', () => {
  it('regression: names each extension once, and only those it reads', () => {
    const document = packedDocument(triangleGlb({
      extensionsUsed: many(30_000, () => ({})).map((_, index) => (index % 2 ? 'KHR_materials_unlit' : `VENDOR_${index}`)),
      extensionsRequired: Array.from({ length: 30_000 }, () => 'KHR_materials_unlit'),
    }));
    expect(document.extensionsUsed).toEqual(['KHR_materials_unlit']);
    expect(document.extensionsRequired).toBeUndefined();
  });

  it('regression: holds only the materials and pictures that are shown, numbered by their first use', () => {
    const names = ['Brick', 'Glass', 'Wood'];
    const document = packedDocument(triangleGlb({
      images: many(3, (at) => ({ uri: dataUri(pngBytes(8 + at, 8), 'image/png') })), samplers: [{ wrapS: 33_071 }, { wrapS: 33_648 }, { wrapT: 33_071 }],
      textures: many(3, (at) => ({ source: at, sampler: at })), materials: names.map((name, index) => ({ name, emissiveTexture: { index } })),
      meshes: [{ primitives: [2, 0, 2].map((material) => ({ attributes: { POSITION: 0 }, material })) }],
    }));
    const { materials, textures, samplers, images, meshes } = document as Record<string, GltfObject[]>;
    expect((meshes![0]!.primitives as GltfObject[]).map(({ material }) => material)).toEqual([0, 1, 0]);
    expect(materials).toEqual([{ name: 'Wood', emissiveTexture: { index: 0 } }, { name: 'Brick', emissiveTexture: { index: 1 } }]);
    expect(textures!.map(({ source, sampler }) => [source, sampler])).toEqual([[0, 0], [1, 1]]);
    expect(samplers).toEqual([{ wrapT: 33_071 }, { wrapS: 33_071 }]);
    expect(images).toHaveLength(2);
  });

  it('regression: holds no notes but short ones on a node, and nothing it does not know', () => {
    const long = 'x'.repeat(5_000);
    const document = packedDocument(triangleGlb({
      extras: { long }, scenes: [{ nodes: [0], extras: { long } }],
      nodes: [{ name: long, mesh: 0, extras: { asset: 'A-17', pivot: 3, deep: { long }, more: long }, extensions: { VENDOR_x: { long } } }, { name: 'Elsewhere', mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, _HEAT: 0 }, material: 0, extras: { long }, extensions: { VENDOR_x: { long } } }], extras: { long } }],
      materials: [{ name: 'Brick', extras: { long }, extensions: { VENDOR_x: { long }, KHR_materials_unlit: {} } }],
    }));
    expect(document.nodes).toEqual([{ name: 'x'.repeat(200), mesh: 0, extras: { asset: 'A-17' } }]);
    expect(document.meshes).toEqual([{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }]);
    expect(document.materials).toEqual([{ name: 'Brick', extensions: { KHR_materials_unlit: {} } }]);
    expect(JSON.stringify(document)).not.toContain('x'.repeat(201));
  });
});

describe('a tree of nodes', () => {
  /** One node in another, and the triangle in the last. */
  const chain = (depth: number) => triangleGlb({ nodes: many(depth, (index) => (index === depth - 1 ? { mesh: 0 } : { children: [index + 1] })) });

  it('regression: may be no deeper than a page can walk, and is told so', async () => {
    expect(refused(chain(MODEL_LIMITS.depth + 1))).toEqual({ code: 'too-deep', detail: { actual: MODEL_LIMITS.depth + 1, limit: MODEL_LIMITS.depth } });
    const model = await importModel({ data: chain(MODEL_LIMITS.depth) });
    expect(model.instance().children).toHaveLength(1);
    model.dispose();
  });

  const ours = (version: number, models: string[] = []) => ({ [TWIN_EXTRAS]: { format: TWIN_FORMAT, version, models: models.map((id) => ({ id })) } });

  it('regression: an office from a newer version that is too much of anything for one piece is told as that', () => {
    const office = (count: number, extra: GltfObject = {}) => triangleGlb({
      nodes: many(count, () => ({ mesh: 0 })), scenes: [{ nodes: Array.from({ length: count }, (_, index) => index), extras: ours(TWIN_VERSION + 1) }], ...extra,
    });
    const picture = { uri: dataUri(pngBytes(8, 8), 'image/png') };
    limitTo({ nodes: 10, images: 1, texture: 8 });
    expect(open(office(10, { images: [picture] })).facts.nodes).toBe(10);
    expect(refused(office(11)).code).toBe('newer-twin');
    expect(refused(office(1, { images: [picture, picture] })).code).toBe('newer-twin');
    expect(refused(office(1, { images: [{ uri: dataUri(pngBytes(9, 8), 'image/png') }] })).code).toBe('newer-twin');
    // What is broken is broken in any version.
    expect(refused(office(1, { nodes: [{ mesh: 0, children: [0] }] })).code).toBe('malformed');
  });

  it('regression: our own marker raises no limit but that of the models the file lists', () => {
    const marked = (model: string) => ({ extras: { [TWIN_EXTRAS]: { model } } });
    /** A body for each name, with so many parts in it. */
    const office = (bodies: string[], parts: number, listed: string[]) => {
      const nodes = bodies.flatMap((id, body) => [
        { ...marked(id), children: Array.from({ length: parts }, (_, part) => body * (parts + 1) + part + 1) }, ...many(parts, () => ({ mesh: 0 })),
      ]);
      return triangleGlb({ nodes, scenes: [{ nodes: bodies.map((_, body) => body * (parts + 1)), extras: ours(TWIN_VERSION, listed) }] });
    };
    limitTo({ nodes: 20 });
    const two = office(['a', 'b'], 20, ['a', 'b']);
    expect(open(two).facts.nodes).toBe(42);
    // The same model twice: each place it is shown at is counted.
    expect(refused(office(['a', 'a'], 21, ['a']))).toEqual({ code: 'too-many-nodes', detail: { actual: 21, limit: 20 } });
    // As one piece it is one model, whatever it says of itself.
    expect(refusalOf(() => openModel({ data: two }, { asPiece: true }))).toEqual({ code: 'too-many-nodes', detail: { actual: 42, limit: 20 } });
  });
});
