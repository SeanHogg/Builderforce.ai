/** Nothing in a model file is read twice, read for nothing, or read on past what a model may have; and a long read stops on the way. */
import { BufferGeometry } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { objFile, pngBytes, refusalOf, stepFile, stlFile, textFile, TRIANGLE_BYTES, triangleDocument, triangleGlb, UNEVEN } from './__fixtures__/modelFiles';
import { imageHeader } from './imageSize';
import { readTwinModel, readTwinModelInSlices } from './importModel';
import { writeGlb } from './mesh/glbContainer';
import { gltfSource, readFloats, type GltfObject } from './mesh/gltfDocument';
import { parseGlb, parseStepTriangles, TRIANGLE_READERS } from './mesh/index';
import { finishInSlices, type Steps } from './mesh/steps';
import { MODEL_LIMITS, type ModelLimits } from './modelLimits';
import { openModel, openModelSteps } from './openModel';
import { readModelParts } from './twin/twinModelRead';

const LIMITS: ModelLimits = { ...MODEL_LIMITS };
/** Lower limits for one test, so that no large file is needed to reach them. */
const limitTo = (limits: Partial<ModelLimits>): void => { Object.assign(MODEL_LIMITS, limits); };
afterEach(() => {
  limitTo(LIMITS);
  vi.restoreAllMocks();
});

function stopsIn(steps: Steps<unknown>): number {
  let stops = 0;
  while (!steps.next().done) stops += 1;
  return stops;
}

const list = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
/** As many of a thing, each an object of its own, as in a file. */
const many = (count: number, make: (index: number) => GltfObject): GltfObject[] => Array.from({ length: count }, (_, index) => make(index));
/** A document whose scene is exactly these nodes. */
const scene = (nodes: GltfObject[], extra: GltfObject = {}): GltfObject => ({ nodes, scenes: [{ nodes: nodes.map((_, index) => index) }], ...extra });
const triangle = (position = 0): GltfObject => ({ attributes: { POSITION: position } });
/** How many numbers of the file's lists were read. */
function numbersRead(work: () => unknown): number {
  const read = vi.spyOn(DataView.prototype, 'getFloat32');
  work();
  const { length } = read.mock.calls;
  read.mockRestore();
  return length;
}

describe('a flat preview of a glTF', () => {
  it('regression: reads a mesh once, however many nodes show it', () => {
    const data = triangleGlb(scene(many(20, () => ({ mesh: 0 }))));
    expect(numbersRead(() => { expect(parseGlb(data)).toHaveLength(20); })).toBe(9);
  });

  it('regression: reads no list that draws no triangle', () => {
    const data = triangleGlb({ meshes: [{ primitives: [{ ...triangle(), mode: 0 }, { ...triangle(), mode: 1 }] }] });
    expect(numbersRead(() => { expect(parseGlb(data)).toEqual([]); })).toBe(0);
  });

  it.each<[string, Partial<ModelLimits>, number]>([
    ['nodes', { fileNodes: 5 }, 5],
    // Three for each triangle, and nine numbers in each list.
    ['vertices', { vertices: 6 }, 2],
    ['numbers', { numbers: 9 * 3 }, 3],
  ])('regression: goes no further than a model may have %s, and shows what it has by then', (_what, limits, shown) => {
    const data = triangleGlb(scene(many(20, (index) => ({ mesh: index })), { meshes: many(20, (index) => ({ primitives: [triangle(index)] })), accessors: many(20, () => list) }));
    expect(parseGlb(data)).toHaveLength(20);
    limitTo(limits);
    expect(parseGlb(data)).toHaveLength(shown);
  });

  it('regression: a list longer than one may be is not read, with its data in the file or not', () => {
    const source = gltfSource(triangleDocument(), TRIANGLE_BYTES);
    limitTo({ points: 2 });
    expect(numbersRead(() => { expect(readFloats(source, 0)).toBeNull(); })).toBe(0);
    limitTo({ points: 3 });
    expect(readFloats(source, 0)!.count).toBe(3);
  });
});

describe('the pictures of a model', () => {
  /** The triangle and one small picture, listed `count` times. */
  function pictured(count: number): ArrayBuffer {
    const png = pngBytes(8, 8);
    const bytes = new Uint8Array(TRIANGLE_BYTES.byteLength + png.byteLength);
    bytes.set(TRIANGLE_BYTES);
    bytes.set(png, TRIANGLE_BYTES.byteLength);
    return writeGlb(triangleDocument({
      images: many(count, () => ({ bufferView: 1, mimeType: 'image/png' })),
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: TRIANGLE_BYTES.byteLength }, { buffer: 0, byteOffset: TRIANGLE_BYTES.byteLength, byteLength: png.byteLength }],
      buffers: [{ byteLength: bytes.byteLength }],
    }), bytes);
  }

  it('regression: are measured once, however often the same one is listed', () => {
    const looks = (count: number): number => {
      const data = pictured(count);
      const read = vi.spyOn(DataView.prototype, 'getUint32');
      expect(openModel({ data }).facts.textures).toBe(count);
      const { length } = read.mock.calls;
      read.mockRestore();
      return length;
    };
    expect(looks(50)).toBe(looks(1));
  });

  it('regression: may not be more than a model may list', () => {
    limitTo({ images: 3 });
    expect(openModel({ data: pictured(3) }).facts.textures).toBe(3);
    expect(refusalOf(() => openModel({ data: pictured(4) }))).toEqual({ code: 'too-many-pictures', detail: { actual: 4, limit: 3 } });
  });

  it('regression: a JPEG says its size within a fixed number of segments, or is not read', () => {
    const jpeg = (segments: number): Uint8Array => new Uint8Array([
      0xff, 0xd8, ...Array.from({ length: segments }, () => [0xff, 0xe0, 0, 2]).flat(), 0xff, 0xc0, 0, 17, 8, 0, 10, 0, 20, 3, 0, 0,
    ]);
    expect(imageHeader(jpeg(100))).toEqual({ width: 20, height: 10, mimeType: 'image/jpeg' });
    expect(imageHeader(jpeg(5_000))).toBeNull();
  });
});

describe('copies drawn as GPU instances', () => {
  const instanced = (attributes: GltfObject): ArrayBuffer => triangleGlb({
    extensionsUsed: ['EXT_mesh_gpu_instancing'], accessors: [list, list, { ...list, count: 2 }],
    nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes } } }],
  });

  it('regression: may carry any number of lists', () => {
    const attributes = Object.fromEntries(Array.from({ length: 200_000 }, (_, index) => [`_${index}`, 1]));
    expect(openModel({ data: instanced(attributes) }).facts.triangles).toBe(3);
  }, 60_000);

  it('regression: are refused when their lists do not say as many, before anything is built', () => {
    expect(refusalOf(() => openModel({ data: instanced({ TRANSLATION: 1, SCALE: 2 }) })).code).toBe('malformed');
  });
});

describe('the parts of a model', () => {
  it('regression: are only what draws a triangle, for an import and an export alike', () => {
    const data = triangleGlb({
      accessors: [list, { ...list, count: 2 }],
      meshes: [{ primitives: [{ ...triangle(), mode: 0 }, triangle(), triangle(1), triangle()] }],
    });
    // One node and its second shape; the export has the node that puts it at rest as well.
    expect(openModel({ data }).facts.nodes).toBe(2);
    expect(readTwinModel({ data }, { id: 'm', name: '' }).model.nodes).toHaveLength(2 + 1);
    limitTo({ nodes: 4 });
    expect(openModel({ data }).facts.nodes).toBe(2);
    // What the file lists is held to the limit too.
    limitTo({ nodes: 3 });
    expect(refusalOf(() => openModel({ data })).code).toBe('too-many-nodes');
  });
});

describe('the names in a STEP file', () => {
  const faces = (name: string): string => `#11=TRIANGULATED_FACE_SET('${name}',#10,$,$,((1,2,3)));`;
  it.each([
    ['a bracket and a semicolon', 'Part (rev 2); left'],
    ['a number sign', 'Bolt #5'],
    ['a quote, written twice', 'Ada\'\'s #5 (1,2,3); bolt'],
    ['what looks like a list', '(1,2,3)'],
  ])('regression: may hold %s', (_what, name) => {
    const points = `#10=COORDINATES_LIST('${name}',3,(${UNEVEN.map((corner) => `(${corner.join(',')})`).join(',')}));`;
    expect(parseStepTriangles(`DATA;\n${points}\n${faces(name)}\nENDSEC;`)).toEqual([{ vertices: UNEVEN }]);
  });
});

describe('a long read stops on the way', () => {
  it('regression: after each mesh of a model with many small ones', () => {
    const source = gltfSource(triangleDocument({ meshes: [{ primitives: many(30, () => triangle()) }] }), TRIANGLE_BYTES);
    expect(stopsIn(readModelParts(source, [0], () => undefined))).toBeGreaterThanOrEqual(30);
  });

  it('regression: between the checks of a glTF', () => {
    expect(stopsIn(openModelSteps({ data: triangleGlb() }))).toBeGreaterThanOrEqual(7);
  });

  it('regression: inside one long STEP entry', () => {
    const entry = `#1=COORDINATES_LIST('${'x'.repeat(40_000)}',1,((0,0,0)));`;
    // Once to find its end, and once to read it.
    expect(stopsIn(TRIANGLE_READERS.step(textFile(entry), { add: () => undefined }))).toBeGreaterThanOrEqual(16);
  });
});

it.each([['stl', stlFile()], ['obj', objFile()], ['step', stepFile()]] as const)('regression: the text of a .%s file is decoded once', (format, small) => {
  // Longer than the start of it, which is looked at to tell what it is.
  const data = textFile(new TextDecoder().decode(small) + '\n'.repeat(4_096));
  const decode = vi.spyOn(TextDecoder.prototype, 'decode');
  expect(openModel({ data, format }).facts.triangles).toBe(1);
  expect(decode.mock.calls.filter(([bytes]) => bytes?.byteLength === data.byteLength)).toHaveLength(1);
});

describe('work that is cancelled', () => {
  it('regression: frees what it holds', async () => {
    const stopping = new AbortController();
    const freed = vi.fn();
    function* work(): Steps<void> {
      try {
        stopping.abort();
        for (;;) yield;
      } finally {
        freed();
      }
    }
    let now = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 1_000));
    await expect(finishInSlices(work(), stopping.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(freed).toHaveBeenCalledTimes(1);
  });

  it('regression: frees the shape a model is measured by', async () => {
    const vertices = 30_000;
    const positions = new Float32Array(vertices * 3).map((_, at) => at % 7);
    const data = writeGlb(triangleDocument({
      accessors: [{ ...list, count: vertices }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }], buffers: [{ byteLength: positions.byteLength }],
    }), new Uint8Array(positions.buffer));
    const as = { id: 'm', name: 'Hill' };
    let looks = 0;
    let last = Infinity;
    const stopping = new AbortController();
    vi.spyOn(Date, 'now').mockImplementation(() => {
      looks += 1;
      if (looks === last) stopping.abort();
      return looks * 1_000;
    });
    const freed = vi.spyOn(BufferGeometry.prototype, 'dispose');
    await readTwinModelInSlices({ data }, as);
    expect(freed).toHaveBeenCalledTimes(1);
    // Again, and cancelled at the end of it: measuring comes last.
    last = looks - 2;
    looks = 0;
    await expect(readTwinModelInSlices({ data }, as, { signal: stopping.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(freed).toHaveBeenCalledTimes(2);
  });
});
