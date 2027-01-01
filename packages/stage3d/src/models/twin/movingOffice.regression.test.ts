/** An office file holds no skeleton and no morph target: an export writes none. A model that has any is left out of it, and told. */
import { describe, expect, it } from 'vitest';
import { openModel, readTwin } from '../__fixtures__/atOnce';
import { listsGlb, refusalOf } from '../__fixtures__/modelFiles';
import type { GltfObject } from '../mesh/gltfDocument';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION } from './twinFile';

const marked = (extras: GltfObject) => ({ extras: { [TWIN_EXTRAS]: extras } });
const pieceOf = (mesh: string, order: number) => marked({ piece: { id: `${mesh}-1`, kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], mesh }, order });

/** An office with a shed and a crane, which shows this shape; `loose`: the office itself shows it too. */
function yard(shape: GltfObject, node: GltfObject, loose = false): ArrayBuffer {
  return listsGlb([[new Uint16Array(12), 'VEC4'], [new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4']], {
    meshes: [{ primitives: [shape], weights: [1] }, { primitives: [{ attributes: { POSITION: 0 } }] }], skins: [{ joints: [4, 5] }],
    nodes: [
      { ...pieceOf('crane', 0), children: [1] }, { ...marked({ model: 'crane' }), children: [6] },
      { ...pieceOf('shed', 1), children: [3] }, { ...marked({ model: 'shed' }), children: [7] },
      {}, {}, { mesh: 0, ...node }, { mesh: 1 }, { mesh: 0, ...node },
    ],
    scenes: [{
      nodes: [0, 2, 4, 5, ...(loose ? [8] : [])],
      ...marked({ format: TWIN_FORMAT, version: TWIN_VERSION, name: 'Yard', levels: [], layers: [], models: ['crane', 'shed'].map((id) => ({ id, name: id, size: [1, 1, 1] })) }),
    }],
  });
}

describe.each<[string, GltfObject, GltfObject]>([
  ['a skeleton', { attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }, { skin: 0 }],
  ['morph targets', { attributes: { POSITION: 0 }, targets: [{ POSITION: 0 }] }, {}],
])('a model with %s', (_what, shape, node) => {
  it('regression: is left out of an office and named, and everything else keeps its place', () => {
    const { content, left } = openModel({ data: yard(shape, node) }, { leaveOut: true });
    expect(left).toEqual(['crane']);
    if (content.kind !== 'gltf') throw new Error('not a glTF');
    const twin = readTwin(content.source).twin!;
    expect(twin.models.map(({ name }) => name)).toEqual(['shed']);
    expect(twin.pieces.map(({ id, mesh }) => [id, mesh])).toEqual([['crane-1', undefined], ['shed-1', 'shed']]);
  });

  it('regression: opens as one piece, whatever the file says of itself', () => {
    expect(openModel({ data: yard(shape, node) }, { asPiece: true }).facts.triangles).toBe(2);
  });

  it('regression: in the office itself, where it cannot be left out, is why the file is refused', () => {
    expect(refusalOf(() => openModel({ data: yard(shape, node, true) }, { leaveOut: true })).code).toBe('moving-in-office');
  });
});
