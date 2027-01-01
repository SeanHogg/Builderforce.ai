/**
 * SKELETONS AT REST. A plain model has no skeleton, so each vertex is put where its joints hold it as the file stands: the export then
 * has the shape the room draws (three's `SkinnedMesh.getVertexPosition`). Nothing in it moves any more, as nothing moves in the room.
 */

import { Matrix4 } from 'three';
import { accessorNumbers, floatsSteps, gltfEntry, type GltfNumbers, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { sceneRoots } from '../mesh/gltfTriangles';
import { STEP_ITEMS, type Steps } from '../mesh/steps';
import { ModelRefused } from '../modelLimits';
import { jointsOf } from '../modelSkins';
import { scenePlaces } from './nodePlace';

/** What each joint does to a vertex of a mesh, in the frame of the node that shows it: sixteen numbers a joint, column by column. */
export type Pose = Float64Array;

/** Joints a vertex follows at most. */
const FOLLOWED = 4;

/** Reads the pose a node shows its mesh in. */
export function poseReader(source: GltfSource, spend: (numbers: number) => void): (index: number) => Steps<Pose> {
  let places: ReturnType<typeof scenePlaces> | undefined;
  const matrices = new Map<unknown, GltfNumbers<Float32Array> | null>();
  return function* (index) {
    places ??= scenePlaces(source.nodes, sceneRoots(source.document));
    const skin = gltfEntry(source.skins, source.nodes[index]?.skin);
    const joints = jointsOf(skin);
    const given = skin?.inverseBindMatrices;
    if (given !== undefined && !matrices.has(given)) {
      spend(accessorNumbers(gltfEntry(source.accessors, given)) ?? 0);
      matrices.set(given, yield* floatsSteps(source, given));
    }
    const inverse = given === undefined ? undefined : matrices.get(given);
    if (!joints.length || inverse === null || (inverse && (inverse.width !== 16 || inverse.count < joints.length))) throw new ModelRefused('malformed');
    const pose = new Float64Array(joints.length * 16);
    const intoNode = places(index).clone().invert();
    const bind = new Matrix4();
    const moved = new Matrix4();
    for (const [at, joint] of joints.entries()) {
      if (at % STEP_ITEMS === STEP_ITEMS - 1) yield;
      moved.multiplyMatrices(intoNode, places(joint));
      if (inverse) moved.multiply(bind.fromArray(inverse.values, at * 16));
      pose.set(moved.elements, at * 16);
    }
    return pose;
  };
}

/** Puts a mesh's points, and turns its normals, as the pose holds them, in place. */
export function* applyPose(
  source: GltfSource, attributes: GltfObject, pose: Pose, positions: GltfNumbers<Float32Array>, normals: GltfNumbers<Float32Array> | null, spend: (numbers: number) => void,
): Steps<void> {
  const read = function* (list: unknown): Steps<Float32Array> {
    spend(accessorNumbers(gltfEntry(source.accessors, list)) ?? 0);
    const found = yield* floatsSteps(source, list);
    if (!found || found.count !== positions.count || found.width !== FOLLOWED) throw new ModelRefused('malformed');
    return found.values;
  };
  const followed = yield* read(attributes.JOINTS_0);
  const strengths = yield* read(attributes.WEIGHTS_0);
  const held = new Float64Array(16);
  for (let vertex = 0; vertex < positions.count; vertex += 1) {
    if (vertex % STEP_ITEMS === STEP_ITEMS - 1) yield;
    const at = vertex * FOLLOWED;
    const sum = Math.abs(strengths[at]!) + Math.abs(strengths[at + 1]!) + Math.abs(strengths[at + 2]!) + Math.abs(strengths[at + 3]!);
    held.fill(0);
    for (let part = 0; part < FOLLOWED; part += 1) {
      // A vertex that follows nothing follows its first joint, as the loader has it.
      const strength = sum > 0 ? strengths[at + part]! / sum : part === 0 ? 1 : 0;
      if (strength === 0) continue;
      const joint = followed[at + part]! * 16;
      if (joint >= pose.length) throw new ModelRefused('malformed');
      for (let cell = 0; cell < 16; cell += 1) held[cell]! += pose[joint + cell]! * strength;
    }
    move(held, positions.values, vertex * 3, 1);
    if (normals) move(held, normals.values, vertex * 3, 0);
  }
}

/** One point (`place` 1) or direction (`place` 0), in place. */
function move(by: Float64Array, values: Float32Array, at: number, place: 0 | 1): void {
  const [x, y, z] = [values[at]!, values[at + 1]!, values[at + 2]!];
  for (let row = 0; row < 3; row += 1) values[at + row] = by[row]! * x + by[row + 4]! * y + by[row + 8]! * z + by[row + 12]! * place;
}
