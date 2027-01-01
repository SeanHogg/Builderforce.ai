// @vitest-environment jsdom
/** A file may show its morph targets by default: an export must be the shape the room draws. */
import { describe, expect, it } from 'vitest';
import { readTwinModel } from '../__fixtures__/atOnce';
import { refusalOf, triangleGlb } from '../__fixtures__/modelFiles';
import { importModel } from '../importModel';
import type { GltfObject } from '../mesh/gltfDocument';

const list = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
/** The triangle, 1 × 2 × 0.5, with itself as a target: shown by half, every side is half as long again. */
const mesh = { primitives: [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 0 }] }] };
const as = { id: 'm', name: '' };

async function sizes(extra: GltfObject) {
  const data = triangleGlb(extra);
  return { exported: readTwinModel({ data }, as).report.size, inRoom: (await importModel({ data })).report.size };
}

describe('morph targets shown by default', () => {
  it.each<[string, GltfObject, number]>([
    ['the mesh says', { meshes: [{ ...mesh, weights: [0.5] }] }, 1.5],
    ['the node says, over its mesh', { meshes: [{ ...mesh, weights: [0.5] }], nodes: [{ mesh: 0, weights: [1] }] }, 2],
    ['nobody says', { meshes: [mesh] }, 1],
  ])('regression: are in an export as the room draws them, as strongly as %s', async (_what, extra, times) => {
    const { exported, inRoom } = await sizes(extra);
    expect(exported).toEqual([1 * times, 2 * times, 0.5 * times]);
    expect(exported).toEqual(inRoom);
  });

  it('regression: are left out of copies drawn as GPU instances, as the room leaves them out', async () => {
    const { exported, inRoom } = await sizes({
      extensionsUsed: ['EXT_mesh_gpu_instancing'], accessors: [list, list], meshes: [{ ...mesh, weights: [1] }],
      nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } } }],
    });
    // The triangle at each of its own corners.
    expect(exported).toEqual([2, 4, 1]);
    expect(exported).toEqual(inRoom);
  });

  it('give nodes that show one mesh differently a shape each, and the others one between them', () => {
    const { model } = readTwinModel({
      data: triangleGlb({ meshes: [mesh], nodes: [{ mesh: 0, weights: [1] }, { mesh: 0 }, { mesh: 0 }], scenes: [{ nodes: [0, 1, 2] }] }),
    }, as);
    expect(model.meshes.map(({ positions }) => positions[3])).toEqual([2, 1]);
    expect(model.nodes.slice(1).map((node) => node.mesh)).toEqual([0, 1, 1]);
  });

  it('must fit the shape they change', () => {
    const data = triangleGlb({ accessors: [list, { ...list, count: 2 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 1 }] }], weights: [1] }] });
    expect(refusalOf(() => readTwinModel({ data }, as)).code).toBe('malformed');
  });
});
