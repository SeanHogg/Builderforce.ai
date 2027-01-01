import { afterEach, describe, expect, it, vi } from 'vitest';
import { yieldToEventLoop } from '@builderforce/code/schedule';
import { openModel, readTwinModel } from './__fixtures__/atOnce';
import { refusalOf, stepFile, textFile, TRIANGLE_BYTES, triangleDocument, triangleGlb } from './__fixtures__/modelFiles';
import { importModel, readTwinModelInSlices } from './importModel';
import { writeGlb } from './mesh/glbContainer';
import { gltfSource, readFloats } from './mesh/gltfDocument';
import { parsePreviewTriangles } from './mesh/index';
import { finishInSlices, type Steps } from './mesh/steps';
import { parseAsciiStl, parseObj } from './mesh/triangles';
import { MODEL_LIMITS } from './modelLimits';

afterEach(() => { vi.restoreAllMocks(); });

/** Every look at the clock finds a slice used up, so the work pauses at each stop. */
function slowClock(): void {
  let now = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 1_000));
}

/** A binary STL of `facets` triangles, each 1 × 1. */
function binaryStl(facets: number): ArrayBuffer {
  const data = new ArrayBuffer(84 + facets * 50);
  const view = new DataView(data);
  view.setUint32(80, facets, true);
  for (let facet = 0; facet < facets; facet += 1) {
    view.setFloat32(84 + facet * 50 + 24, 1, true);
    view.setFloat32(84 + facet * 50 + 40, 1, true);
  }
  return data;
}

describe('a large model', () => {
  it('regression: lets the page have a turn while it is read, and comes out whole', async () => {
    slowClock();
    let turns = 0;
    let reading = true;
    const page = (async () => { while (reading) { await yieldToEventLoop(); turns += 1; } })();
    const model = await importModel({ data: binaryStl(20_000), format: 'stl' });
    reading = false;
    await page;
    expect(model.report).toMatchObject({ triangles: 20_000, size: [1, 0, 1] });
    // Four stops while reading and fourteen while measuring; a turn is counted for most of them.
    expect(turns).toBeGreaterThan(10);
  });

  it('regression: stops being read once it is cancelled', async () => {
    slowClock();
    const facets = 40_000;
    const data = binaryStl(facets);
    const read = vi.spyOn(DataView.prototype, 'getFloat32');
    const stopping = new AbortController();
    const importing = importModel({ data, format: 'stl' }, { signal: stopping.signal });
    const ended = expect(importing).rejects.toMatchObject({ name: 'AbortError' });
    await yieldToEventLoop();
    await yieldToEventLoop();
    stopping.abort();
    await ended;
    const done = read.mock.calls.length;
    for (let lap = 0; lap < 20; lap += 1) await yieldToEventLoop();
    expect(read.mock.calls.length).toBe(done);
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThan(facets * 9);
  });

  it('regression: is read for an export in slices too, and not to its end once that is cancelled', async () => {
    const vertices = 30_000;
    const positions = new Float32Array(vertices * 3).map((_, at) => at % 7);
    const data = writeGlb(triangleDocument({
      accessors: [{ bufferView: 0, componentType: 5126, count: vertices, type: 'VEC3' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }], buffers: [{ byteLength: positions.byteLength }],
    }), new Uint8Array(positions.buffer));
    const as = { id: 'm', name: 'Hill' };
    expect(await readTwinModelInSlices({ data }, as)).toEqual(readTwinModel({ data }, as));

    const read = vi.spyOn(DataView.prototype, 'getFloat32');
    const stopping = new AbortController();
    let looks = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => {
      looks += 1;
      if (looks === 6) stopping.abort();
      return looks * 1_000;
    });
    await expect(readTwinModelInSlices({ data }, as, { signal: stopping.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(read.mock.calls.length).toBeLessThan(vertices * 3);
  });

  it('regression: does not start for a caller that has already left', async () => {
    const started = vi.fn();
    function* work(): Steps<void> { started(); yield; }
    await expect(finishInSlices(work(), AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
    expect(started).not.toHaveBeenCalled();
  });

  it('regression: a STEP file may not list more points than a model may use', () => {
    const { points } = MODEL_LIMITS;
    try {
      // The fixture lists three points.
      Object.assign(MODEL_LIMITS, { points: 2 });
      expect(refusalOf(() => openModel({ data: stepFile(), format: 'step' })).code).toBe('too-many-triangles');
      expect(parsePreviewTriangles(stepFile(), 'step')).toEqual([]);
    } finally {
      Object.assign(MODEL_LIMITS, { points });
    }
    expect(openModel({ data: stepFile(), format: 'step' }).facts.triangles).toBe(1);
  });
});

it('regression: a list with no data of its own is held to the one limit for points', () => {
  const { points } = MODEL_LIMITS;
  // One entry is changed, to the triangle's own first number; the rest are zeros.
  const sparse = { count: 1, indices: { bufferView: 0, componentType: 5125 }, values: { bufferView: 0 } };
  const source = gltfSource(triangleDocument({ accessors: [{ componentType: 5126, type: 'SCALAR', count: 3, sparse }] }), TRIANGLE_BYTES);
  expect([...readFloats(source, 0)!.values]).toEqual([0, 0, 0]);
  try {
    Object.assign(MODEL_LIMITS, { points: 2 });
    expect(readFloats(source, 0)).toBeNull();
  } finally {
    Object.assign(MODEL_LIMITS, { points });
  }
});

describe('the triangles themselves', () => {
  it('reads a small number written with a negative exponent', () => {
    expect(parseAsciiStl('vertex 1.5e-05 0 0\r\nvertex -2E-3 1 0\nvertex 0 0 1e+2\nendfacet')).toEqual([
      { vertices: [[1.5e-5, 0, 0], [-2e-3, 1, 0], [0, 0, 100]] },
    ]);
  });

  it('fans an OBJ face, counts back from the end and leaves out a corner that does not exist', () => {
    const points = 'v 0 0 0\r\n  v 1 0 0 1.0\nv 1 1 0\nv 0 1 0\nv 1 2\n';
    const first = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
    const second = [[0, 0, 0], [1, 1, 0], [0, 1, 0]];
    expect(parseObj(`${points}f 1/1/1 2//2 9 3 x 0 -1\n`).map(({ vertices }) => vertices)).toEqual([first, second]);
  });

  it('keeps every triangle of a file that outgrows the first room made for it', () => {
    const count = 9_000;
    const faces = Array.from({ length: count }, (_, index) => `v ${index} 0 0\nv ${index} 1 0\nv ${index} 0 1\nf -3 -2 -1`).join('\n');
    const { content, facts } = openModel({ data: textFile(faces), format: 'obj' });
    if (content.kind !== 'mesh') throw new Error('not a mesh');
    const { positions, normals } = content.parts.meshes[0]!;
    expect(facts.triangles).toBe(count);
    expect([positions.length, normals!.length]).toEqual([count * 9, count * 9]);
    expect([...positions.slice(-9)]).toEqual([count - 1, 0, 0, count - 1, 1, 0, count - 1, 0, 1]);
    expect([...normals!.slice(-3)]).toEqual([1, 0, 0]);
  });
});

describe('copies drawn as GPU instances', () => {
  const list = { componentType: 5126, type: 'VEC3', bufferView: 0 };
  /** The triangle, once for each of `count` places; the three there are in the file are its own corners. */
  const instanced = (count: number, more: Record<string, unknown> = {}) => triangleGlb({
    extensionsUsed: ['EXT_mesh_gpu_instancing'],
    nodes: [{ name: 'Tower', mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1, ...more } } } }],
    accessors: [{ ...list, count: 3 }, { ...list, count }, { ...list, count: 2 }],
  });

  it('regression: are all read for an export, where they stand, sharing one shape', async () => {
    const { model, report } = readTwinModel({ data: instanced(3) }, { id: 'm', name: 'Towers' });
    const copies = model.nodes.filter(({ mesh }) => mesh !== undefined);
    expect(copies.map(({ position }) => position)).toEqual([[0, 0, 0], [1, 0, 0], [0, 2, 0.5]]);
    expect(copies.map(({ mesh, parent }) => [mesh, model.nodes[parent!]!.name])).toEqual([[0, 'Tower'], [0, 'Tower'], [0, 'Tower']]);
    expect(model.meshes).toHaveLength(1);
    expect(model.size).toEqual([2, 4, 1]);
    expect((await importModel({ data: instanced(3) })).report.size).toEqual(report.size);
  });

  it('regression: refuses more copies than a model may have parts, rather than losing some', () => {
    expect(refusalOf(() => readTwinModel({ data: instanced(MODEL_LIMITS.nodes + 1) }, { id: 'm', name: '' })).code).toBe('too-many-nodes');
  });

  it('refuses lists that do not agree on how many there are', () => {
    expect(refusalOf(() => readTwinModel({ data: instanced(3, { SCALE: 2 }) }, { id: 'm', name: '' })).code).toBe('malformed');
  });
});
