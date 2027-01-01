import { afterEach, describe, expect, it, vi } from 'vitest';
import { objFile, refusalOf, stlFile, textFile, TRIANGLE_BYTES, triangleDocument, triangleGlb } from './__fixtures__/modelFiles';
import { importModel, readTwinModel } from './importModel';
import { writeGlb } from './mesh/glbContainer';
import { parsePreviewTriangles, TRIANGLE_READERS } from './mesh/index';
import type { Steps } from './mesh/steps';
import { asciiStlCountSteps, objCountSteps } from './mesh/triangles';
import { MODEL_LIMITS, type ModelLimits } from './modelLimits';
import { openModel, openModelSteps } from './openModel';

const LIMITS: ModelLimits = { ...MODEL_LIMITS };
/** Lower limits for one test, so that no large file is needed to reach them. */
const limitTo = (limits: Partial<ModelLimits>): void => { Object.assign(MODEL_LIMITS, limits); };
afterEach(() => {
  Object.assign(MODEL_LIMITS, LIMITS);
  vi.restoreAllMocks();
});

/** How often the work stops before it ends, or is refused. */
function stopsIn(steps: Steps<unknown>): number {
  let stops = 0;
  try {
    while (!steps.next().done) stops += 1;
  } catch (error) {
    if ((error as Error).name !== 'ModelRefused') throw error;
  }
  return stops;
}

describe('a flat preview', () => {
  it('regression: takes no more triangles from one long OBJ face than a model may have, and reads no further', () => {
    limitTo({ triangles: 10 });
    const face = textFile(`v 0 0 0\nv 1 0 0\nv 0 1 0\nf${' 1 2 3'.repeat(20_000)}\n`);
    const words = vi.spyOn(String.prototype, 'split');
    const triangles = parsePreviewTriangles(face, 'obj');
    const read = words.mock.calls.length;
    words.mockRestore();
    expect(triangles).toHaveLength(10);
    expect(read).toBeLessThan(10_000);
  });

  it('regression: takes no more from an STL or from a glTF whose nodes share a mesh', () => {
    limitTo({ triangles: 10 });
    const facets = new TextDecoder().decode(stlFile()).repeat(20);
    expect(parsePreviewTriangles(textFile(facets), 'stl')).toHaveLength(10);
    const nodes = Array.from({ length: 20 }, () => ({ mesh: 0 }));
    expect(parsePreviewTriangles(triangleGlb({ nodes, scenes: [{ nodes: nodes.map((_, index) => index) }] }), 'glb')).toHaveLength(10);
  });
});

describe('a long read stops now and then', () => {
  const sink = { add: () => undefined };
  const many = 20_000;

  it.each([
    ['entries without a point', '#1=COORDINATES_LIST();'.repeat(many)],
    ['entries without a number', 'COORDINATES_LIST();'.repeat(many)],
    ['points that are not numbers', `#1=COORDINATES_LIST('',1,(${'(.,.,.),'.repeat(many)}(0,0,0)));`],
    ['an entry that goes on past many ends', `#1=COORDINATES_LIST(${';'.repeat(many)}`],
  ])('regression: in a STEP file of %s', (_what, text) => {
    expect(stopsIn(TRIANGLE_READERS.step(textFile(text), sink))).toBeGreaterThanOrEqual(4);
  });

  it('regression: while the triangles of a text file are counted, even those of one face', () => {
    const face = `f${' 1'.repeat(200_000)}`;
    expect(stopsIn(objCountSteps(face))).toBeGreaterThanOrEqual(4);
    expect(stopsIn(asciiStlCountSteps('endfacet\n'.repeat(50_000)))).toBeGreaterThanOrEqual(4);
    // Refused by the count alone, which an open waits for in steps too.
    limitTo({ triangles: 10 });
    expect(stopsIn(openModelSteps({ data: textFile(`v 0 0 0\n${face}\n`), format: 'obj' }))).toBeGreaterThanOrEqual(4);
  });
});

describe('points', () => {
  it('regression: a STEP point that is not a number counts as listed', () => {
    limitTo({ points: 10 });
    const data = textFile(`#1=COORDINATES_LIST('',1,(${'(.,.,.),'.repeat(20)}(0,0,0)));`);
    expect(refusalOf(() => openModel({ data, format: 'step' })).code).toBe('too-many-triangles');
  });

  it('regression: an OBJ may not list more than a model may use', () => {
    // The fixture lists three.
    limitTo({ points: 2 });
    expect(refusalOf(() => openModel({ data: objFile(), format: 'obj' })).code).toBe('too-many-triangles');
    expect(parsePreviewTriangles(objFile(), 'obj')).toEqual([]);
    limitTo({ points: 3 });
    expect(openModel({ data: objFile(), format: 'obj' }).facts.triangles).toBe(1);
  });
});

it('regression: a turned copy is measured by its vertices, so a model is as big in the room as in an export', async () => {
  const bytes = new Uint8Array(TRIANGLE_BYTES.byteLength + 16);
  bytes.set(TRIANGLE_BYTES);
  // An eighth of a turn about Z.
  bytes.set(new Uint8Array(new Float32Array([0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)]).buffer), TRIANGLE_BYTES.byteLength);
  const data = writeGlb(triangleDocument({
    extensionsUsed: ['EXT_mesh_gpu_instancing'],
    nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { ROTATION: 1 } } } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 1, type: 'VEC4' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 16 }],
    buffers: [{ byteLength: bytes.byteLength }],
  }), bytes);
  const imported = await importModel({ data });
  const exported = readTwinModel({ data }, { id: 'm', name: '' });
  [1.5 * Math.SQRT2, Math.SQRT2, 0.5].forEach((side, axis) => {
    expect(imported.report.size[axis]).toBeCloseTo(side, 5);
    expect(exported.report.size[axis]).toBeCloseTo(side, 5);
  });
});

describe('the parts of a model', () => {
  const list = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
  const primitive = { attributes: { POSITION: 0 } };
  const copies = triangleGlb({
    extensionsUsed: ['EXT_mesh_gpu_instancing'], accessors: [list, list],
    nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } } }],
  });
  const primitives = triangleGlb({ meshes: [{ primitives: [primitive, primitive] }], nodes: [{ mesh: 0 }, { mesh: 0 }], scenes: [{ nodes: [0, 1] }] });

  // One node with three copies, and two nodes of two primitives: four parts each.
  it.each([['copies', copies], ['primitives', primitives]])('regression: are counted alike by an import and an export, with %s', (_what, data) => {
    limitTo({ nodes: 4 });
    expect(openModel({ data }).facts.nodes).toBe(4);
    // And the node that puts the model at rest.
    expect(readTwinModel({ data }, { id: 'm', name: '' }).model.nodes).toHaveLength(4 + 1);
    limitTo({ nodes: 3 });
    expect(refusalOf(() => openModel({ data }))).toEqual({ code: 'too-many-nodes', detail: { actual: 4, limit: 3 } });
  });
});
