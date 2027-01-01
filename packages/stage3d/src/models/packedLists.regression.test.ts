/** The lists the loader is given: each as its shape shows it, one element after another, with nothing left to add for every frame. */
import { describe, expect, it, vi } from 'vitest';
import { openModel, readTwinModel } from './__fixtures__/atOnce';
import { limitTo } from './__fixtures__/limitTo.test-util';
import { listsGlb, refusalOf, TRIANGLE_BYTES, triangleDocument, triangleGlb } from './__fixtures__/modelFiles';
import { packedSource, packing } from './__fixtures__/packedFile';
import { importModel } from './importModel';
import { writeGlb } from './mesh/glbContainer';
import { gltfSource, primitivesOf, readFloats, readWholes, type GltfObject, type GltfSource } from './mesh/gltfDocument';
import { finish, STEP_ITEMS, type Steps } from './mesh/steps';
import { openModelSteps } from './openModel';
import { shownPrimitives } from './twin/twinMorph';

const triangle = { attributes: { POSITION: 0 } };
const upright = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
const attributesOf = (primitive: GltfObject): GltfObject => primitive.attributes as GltfObject;
const shapesOf = (source: GltfSource): GltfObject[] => source.meshes.flatMap(primitivesOf);

/** The size of a file's model as the room draws it, which an export of it must have too. */
async function sizeOf(data: ArrayBuffer): Promise<[number, number, number]> {
  const inRoom = await importModel({ data });
  inRoom.dispose();
  expect(readTwinModel({ data }, { id: 'm', name: '' }).report.size).toEqual(inRoom.report.size);
  return inRoom.report.size;
}

describe('morph targets', () => {
  it('regression: that do not all change the same lists are added in, each to the lists the shape has', async () => {
    const data = listsGlb([[upright, 'VEC3']], {
      meshes: [{ primitives: [{ ...triangle, targets: [{ NORMAL: 1 }, { POSITION: 0, COLOR_0: 1 }, { POSITION: 0 }] }], weights: [1, 1, 0] }],
    });
    const source = packedSource(data);
    const [shape] = shapesOf(source);
    expect(shape).not.toHaveProperty('targets');
    expect(source.meshes[0]).not.toHaveProperty('weights');
    expect(Object.keys(attributesOf(shape!))).toEqual(['POSITION']);
    expect([...readFloats(source, attributesOf(shape!).POSITION)!.values]).toEqual([0, 0, 0, 2, 0, 0, 0, 4, 1]);
    // The bounds the file gave are those of the shape before its targets.
    expect(source.accessors[0]).not.toHaveProperty('max');
    expect(await sizeOf(data)).toEqual([2, 4, 1]);
  });

  it('regression: change the normals a shape has, also where no target moves its points', () => {
    const source = packedSource(listsGlb([[upright, 'VEC3']], {
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, targets: [{ NORMAL: 1 }] }], weights: [0.5] }],
    }));
    const attributes = attributesOf(shapesOf(source)[0]!);
    expect([...readFloats(source, attributes.NORMAL)!.values].slice(0, 3)).toEqual([0, 0, 1.5]);
    expect(readFloats(source, attributes.POSITION)!.values[7]).toBe(2);
  });

  it('regression: shown differently by two nodes make a shape for each', () => {
    const source = packedSource(triangleGlb({
      meshes: [{ primitives: [{ ...triangle, targets: [{ POSITION: 0 }, { POSITION: 0 }] }], weights: [0, 0.5] }],
      nodes: [{ mesh: 0 }, { mesh: 0, weights: [1, 1] }, { mesh: 0 }], scenes: [{ nodes: [0, 1, 2] }],
    }));
    expect(source.nodes.map(({ mesh }) => mesh)).toEqual([0, 1, 0]);
    expect(shapesOf(source).map((shape) => readFloats(source, attributesOf(shape).POSITION)!.values[7])).toEqual([3, 6]);
  });

  it('regression: may be more on one shape of a mesh than on another', async () => {
    const targets = (count: number) => Array.from({ length: count }, () => ({ POSITION: 0 }));
    expect(await sizeOf(triangleGlb({ meshes: [{ primitives: [{ ...triangle, targets: targets(2) }, { ...triangle, targets: targets(1) }], weights: [0, 1] }] }))).toEqual([2, 4, 1]);
  });

  it('regression: count as work on a shape without points too', () => {
    const empty = { componentType: 5126, type: 'VEC3', count: 0 };
    const data = triangleGlb({
      accessors: [...triangleDocument().accessors as GltfObject[], empty],
      meshes: [{ primitives: [triangle, { attributes: { POSITION: 1 }, targets: [{}, {}, {}] }] }],
    });
    limitTo({ vertices: 6 });
    expect(openModel({ data }).facts.triangles).toBe(1);
    limitTo({ vertices: 5 });
    expect(refusalOf(() => openModel({ data })).code).toBe('too-many-triangles');
  });

  it('regression: a mesh is looked through once, however many nodes show it', () => {
    const weights = vi.fn(() => [1]);
    const mesh = Object.defineProperty({ primitives: [{ ...triangle, targets: [{ POSITION: 0 }] }] }, 'weights', { get: weights, enumerable: true });
    const shown = shownPrimitives(gltfSource(triangleDocument({ meshes: [mesh] }), TRIANGLE_BYTES));
    const nodes = Array.from({ length: 50 }, () => finish(shown({ mesh: 0 })));
    expect(new Set(nodes).size).toBe(1);
    expect(nodes[0]![0]!.moves.map(({ weight }) => weight)).toEqual([1]);
    expect(weights).toHaveBeenCalledTimes(1);
  });

  const withTargets = (count: number, target: unknown = {}) => triangleGlb({ meshes: [{ primitives: [{ ...triangle, targets: Array.from({ length: count }, () => target) }] }] });

  it('regression: are limited for a new model; one that is stored with more still opens', () => {
    limitTo({ targets: 2 });
    expect(openModel({ data: withTargets(2) }).facts.triangles).toBe(1);
    expect(refusalOf(() => openModel({ data: withTargets(3) }))).toEqual({ code: 'too-many-targets', detail: { actual: 3, limit: 2 } });
    expect(openModel({ data: withTargets(3) }, { stored: true, asPiece: true }).facts.triangles).toBe(1);
  });

  it.each([['that say nothing', {}], ['that are no targets', 0]])('regression: %s are gone through in steps too, so a page can end it', (_what, target) => {
    const as = { stored: true, asPiece: true };
    const data = withTargets(5 * STEP_ITEMS, target);
    for (const steps of [openModelSteps({ data }, as), packing(data, as)] as Steps<unknown>[]) {
      let stops = 0;
      while (!steps.next().done) stops += 1;
      expect(stops).toBeGreaterThanOrEqual(5);
    }
  });

  it.each([
    ['with an opacity, by one without: it counts as opaque', 4, 3, [1.25, 1.25, 1.25, 1.5]],
    ['without an opacity, by one with: it is left out', 3, 4, [1.25, 1.25, 1.25]],
  ] as const)('regression: change colours %s, as three does', (_what, own, change, colour) => {
    const colours = (parts: 3 | 4, value: number) => [new Float32Array(3 * parts).fill(value), `VEC${parts}`] as const;
    const data = listsGlb([colours(own, 1), colours(change, 0.5)], {
      meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, targets: [{ COLOR_0: 2 }] }], weights: [0.5] }],
    });
    const source = packedSource(data);
    expect([...readFloats(source, attributesOf(shapesOf(source)[0]!).COLOR_0)!.values].slice(0, own)).toEqual(colour);
  });
});

it('regression: a list that has to be made is made when it is written, one at a time', () => {
  const shapes = 4;
  const numbers = 3 * 3;
  const steps = packing(triangleGlb({ meshes: [{ primitives: Array.from({ length: shapes }, () => ({ ...triangle, targets: [{ POSITION: 0 }] })), weights: [1] }] }));
  const read = vi.spyOn(DataView.prototype, 'getFloat32');
  const reads: number[] = [];
  while (!steps.next().done) reads.push(read.mock.calls.length);
  read.mockRestore();
  // Its own points and those of its target, for one shape between two stops.
  const grown = reads.map((count, at) => count - (reads[at - 1] ?? 0)).filter((count) => count > 0);
  expect(grown).toEqual(Array.from({ length: shapes }, () => 2 * numbers));
});

describe('strips and fans', () => {
  it('regression: are told as plain triangles over the points they share', () => {
    const points = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    const source = packedSource(listsGlb([[points, 'VEC3'], [new Uint16Array([3, 2, 1, 0]), 'SCALAR']], {
      meshes: [{ primitives: [{ mode: 5 }, { mode: 6 }, { mode: 5, indices: 2 }].map((shape) => ({ attributes: { POSITION: 1 }, ...shape })) }],
    }));
    const shapes = shapesOf(source);
    expect(shapes.some((shape) => 'mode' in shape)).toBe(false);
    expect(new Set(shapes.map((shape) => attributesOf(shape).POSITION)).size).toBe(1);
    expect(shapes.map(({ indices }) => [...readWholes(source, indices)!.values])).toEqual([[0, 1, 2, 2, 1, 3], [1, 2, 0, 2, 3, 0], [3, 2, 1, 1, 2, 0]]);
  });
});

describe('a list that shares its part of the file with others', () => {
  /** The triangle with a number of something else after each point; its last point is moved by a sparse change when `moved`. */
  function interleaved(moved: boolean): ArrayBuffer {
    const bin = new Uint8Array(64);
    new Float32Array(bin.buffer, 0, 12).set([0, 0, 0, 99, 1, 0, 0, 99, 0, 2, 0.5, 99]);
    new Uint32Array(bin.buffer, 48, 1).set([2]);
    new Float32Array(bin.buffer, 52, 3).set([0, 5, 1]);
    const sparse = { count: 1, indices: { bufferView: 1, componentType: 5125 }, values: { bufferView: 2 } };
    return writeGlb(triangleDocument({
      buffers: [{ byteLength: 64 }],
      bufferViews: [{ buffer: 0, byteLength: 48, byteStride: 16 }, { buffer: 0, byteOffset: 48, byteLength: 4 }, { buffer: 0, byteOffset: 52, byteLength: 12 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', ...(moved ? { sparse } : {}) }],
    }), bin);
  }

  it.each<[string, boolean, [number, number, number]]>([['as it stands', false, [1, 2, 0.5]], ['with some of it changed', true, [1, 5, 1]]])(
    'regression: is written out with nothing between its elements, %s', async (_what, moved, size) => {
      const data = interleaved(moved);
      const { bufferViews, accessors } = packedSource(data);
      expect(bufferViews).toEqual([{ buffer: 0, byteOffset: 0, byteLength: 36 }]);
      expect(accessors[0]).not.toHaveProperty('sparse');
      expect(await sizeOf(data)).toEqual(size);
    });
});

it('regression: a new model whose shape has no points for its triangles is refused; one stored already is drawn without it', async () => {
  const data = listsGlb([[new Uint16Array([0, 1, 2]), 'SCALAR']], { meshes: [{ primitives: [triangle, { attributes: {}, indices: 1 }] }] });
  expect(refusalOf(() => openModel({ data })).code).toBe('malformed');
  const { report, dispose } = await importModel({ data }, { stored: true, asPiece: true });
  dispose();
  expect(report).toMatchObject({ triangles: 1, size: [1, 2, 0.5] });
});

it('regression: packing stops after each shape, so a page can end it', () => {
  const steps = packing(triangleGlb({ meshes: [{ primitives: Array.from({ length: 50 }, () => triangle) }] }));
  let stops = 0;
  while (!steps.next().done) stops += 1;
  expect(stops).toBeGreaterThanOrEqual(50);
});
