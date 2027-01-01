/** A model with a skeleton goes into a file in the shape the room draws it in. */
import { expect, it } from 'vitest';
import { readTwinModel } from '../__fixtures__/atOnce';
import { figureGlb, listsGlb } from '../__fixtures__/modelFiles';
import { importModel, readTwinModelInSlices } from '../importModel';

const exported = (data: ArrayBuffer) => readTwinModel({ data }, { id: 'figure', name: 'Figure' });
const rounded = (values: ArrayLike<number>) => Array.from(values, (value) => Math.round(value * 1_000) / 1_000 + 0);

it('regression: as its joints hold it, as big as in the room, and nothing is said to be lost', async () => {
  const data = figureGlb();
  const inRoom = await importModel({ data });
  inRoom.dispose();
  const { model, report } = exported(data);
  expect(rounded(report.size)).toEqual([1, 7, 0.5]);
  expect(report.size).toEqual(inRoom.report.size);
  // In the frame of its own node, which stands 7 m to the side: the tip follows the joint 5 m up.
  expect(rounded(model.meshes[0]!.positions)).toEqual([-7, 0, 0, -6, 0, 0, -7, 7, 0.5]);
  expect(report.warnings).toEqual([]);
});

it('regression: each node that shows the shape has it where its own joints hold it', () => {
  const { model } = exported(figureGlb({
    skins: [{ joints: [1, 2] }, { joints: [2, 1] }], nodes: [{ mesh: 0, skin: 0 }, {}, { translation: [0, 5, 0] }, { mesh: 0, skin: 1 }, { mesh: 0 }], scenes: [{ nodes: [0, 1, 2, 3, 4] }],
  }));
  expect(model.meshes.map(({ positions }) => rounded(positions))).toEqual([
    [0, 0, 0, 1, 0, 0, 0, 7, 0.5], [0, 5, 0, 1, 5, 0, 0, 2, 0.5],
    // Without a skeleton it is as it was drawn.
    [0, 0, 0, 1, 0, 0, 0, 2, 0.5],
  ]);
});

it('regression: a joint outside the scene stands where the room has it', async () => {
  // The head is in no scene, so nothing moves it up.
  const data = figureGlb({ scenes: [{ nodes: [0, 1] }] });
  const stored = { stored: true, asPiece: true };
  const inRoom = await importModel({ data }, stored);
  inRoom.dispose();
  const { report } = await readTwinModelInSlices({ data }, { id: 'figure', name: 'Figure' }, stored);
  expect(rounded(report.size)).toEqual([1, 2, 0.5]);
  expect(report.size).toEqual(inRoom.report.size);
});

it('regression: its joints start from where the file binds them, and its normals turn with them', async () => {
  // Bound 1 m to the side, and turned a quarter about Z as the file stands.
  const bound = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 1]);
  const data = listsGlb([
    [new Uint16Array(12), 'VEC4'], [new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4'],
    [new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]), 'VEC3'], [bound, 'MAT4'],
  ], {
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2, NORMAL: 3 } }] }], skins: [{ joints: [1], inverseBindMatrices: 4 }],
    nodes: [{ mesh: 0, skin: 0 }, { rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }], scenes: [{ nodes: [0, 1] }],
  });
  const { model, report } = exported(data);
  expect(rounded(model.meshes[0]!.positions)).toEqual([0, -1, 0, 0, 0, 0, -2, -1, 0.5]);
  expect(rounded(model.meshes[0]!.normals!)).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const inRoom = await importModel({ data });
  inRoom.dispose();
  inRoom.report.size.forEach((side, axis) => expect(report.size[axis]).toBeCloseTo(side, 5));
});
