import { describe, expect, it } from 'vitest';
import { dataUri, pngBytes, refusalOf, triangleDocument, triangleGlb } from './__fixtures__/modelFiles';
import { gltfSource, type GltfObject } from './mesh/gltfDocument';
import { MODEL_LIMITS } from './modelLimits';
import { openModel } from './openModel';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION } from './twin/twinFile';
import { readTwin } from './twin/twinRead';

const open = (extra: GltfObject) => openModel({ data: triangleGlb(extra) });
const refused = (extra: GltfObject) => refusalOf(() => open(extra));

const position = { componentType: 5126, type: 'VEC3', bufferView: 0, count: 3 };
const primitive = { attributes: { POSITION: 0 } };
/** Accepted for one accessor, as `triangles` corners each. */
const most = MODEL_LIMITS.triangles * 3;

describe('accessors', () => {
  it.each([-3, 1.5, '3', null, undefined])('regression: refuses a count of %s', (count) => {
    expect(refused({ accessors: [position, { ...position, count }] }).code).toBe('malformed');
  });

  it('regression: refuses one with no data behind it, unless it is a morph target that moves nothing', () => {
    const empty = { componentType: 5126, type: 'VEC3', count: 3 };
    expect(refused({ accessors: [position, empty] }).code).toBe('malformed');
    expect(open({ accessors: [position, empty], meshes: [{ primitives: [{ ...primitive, targets: [{ POSITION: 1 }] }] }] }).facts.triangles).toBe(1);
  });

  it('regression: refuses lists that are each allowed but too much together', () => {
    const lists = (count: number) => [position, ...Array.from({ length: count }, () => ({ ...position, count: most }))];
    const fitting = Math.floor(MODEL_LIMITS.numbers / (most * 3));
    expect(open({ accessors: lists(fitting - 1) }).facts.triangles).toBe(1);
    expect(refused({ accessors: lists(fitting + 1) })).toMatchObject({ code: 'too-many-triangles', detail: { limit: MODEL_LIMITS.triangles } });
  });
});

describe('vertices, counted for every use', () => {
  /** One triangle taken from a list of `count` vertices. */
  const accessors = (count: number) => [{ ...position, count }, { componentType: 5125, type: 'SCALAR', bufferView: 0, count: 3 }];
  const indexed = { ...primitive, indices: 1 };
  const uses = Math.floor(MODEL_LIMITS.vertices / most) + 1;

  it('regression: refuses a big list that many nodes show', () => {
    const shown = (count: number): GltfObject => ({
      accessors: accessors(most), meshes: [{ primitives: [indexed] }],
      scenes: [{ nodes: Array.from({ length: count }, (_, index) => index) }], nodes: Array.from({ length: count }, () => ({ mesh: 0 })),
    });
    expect(open(shown(uses - 1)).facts.triangles).toBe(uses - 1);
    expect(refused(shown(uses)).code).toBe('too-many-triangles');
  });

  it('regression: counts morph targets and instances as uses', () => {
    const targets = Array.from({ length: uses }, () => ({ POSITION: 0 }));
    expect(refused({ accessors: accessors(most), meshes: [{ primitives: [{ ...indexed, targets }] }] }).code).toBe('too-many-triangles');
    expect(refused({
      accessors: [...accessors(most), { ...position, count: uses }], meshes: [{ primitives: [indexed] }],
      nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 2 } } } }],
    }).code).toBe('too-many-triangles');
  });
});

it('regression: refuses pictures that are each allowed but too much together', () => {
  const side = MODEL_LIMITS.texture;
  const fitting = MODEL_LIMITS.pixels / (side * side);
  const images = (count: number) => ({ images: Array.from({ length: count }, () => ({ uri: dataUri(pngBytes(side, side), 'image/png') })) });
  expect(open(images(fitting)).facts.textures).toBe(fitting);
  const { code, detail } = refused(images(fitting + 1));
  expect(code).toBe('texture-too-large');
  expect(detail.actual).toBe(side);
  expect(detail.limit).toBeLessThan(side);
});

describe('the models in one of our own files', () => {
  const ours = (extras: GltfObject) => ({ extras: { [TWIN_EXTRAS]: extras } });
  const ids = (count: number) => Array.from({ length: count }, (_, index) => `model-${index}`);
  const scene = (count: number) => ({ nodes: [0], ...ours({ format: TWIN_FORMAT, version: TWIN_VERSION, models: ids(count).map((id) => ({ id, name: id })) }) });

  it('regression: reads each node into one model only, however deep one stands in another', () => {
    const nodes = ids(20).flatMap((model, index) => [
      { ...ours({ model }), children: [index * 2 + 1, ...(index < 19 ? [index * 2 + 2] : [])] }, { mesh: 0 },
    ]);
    const { twin } = readTwin(gltfSource(triangleDocument({ nodes, scenes: [scene(20)] }), new Uint8Array(36)));
    expect(twin!.models.map((model) => model.nodes.length)).toEqual(Array.from({ length: 20 }, () => 1));
  });

  it('regression: refuses models that share one list and are too much together', () => {
    const { numbers } = MODEL_LIMITS;
    const sharing = (count: number) => () => readTwin(gltfSource(triangleDocument({
      nodes: [{ children: ids(count).map((_, index) => index * 2 + 1) }, ...ids(count).flatMap((model, index) => [{ ...ours({ model }), children: [index * 2 + 2] }, { mesh: 0 }])],
      scenes: [scene(count)],
    }), new Uint8Array(36)));
    try {
      // Nine numbers a model; the real limit would need half a gigabyte to reach.
      Object.assign(MODEL_LIMITS, { numbers: 30 });
      expect(sharing(3)().twin!.models).toHaveLength(3);
      expect(refusalOf(sharing(4)).code).toBe('too-many-triangles');
    } finally {
      Object.assign(MODEL_LIMITS, { numbers });
    }
  });
});
