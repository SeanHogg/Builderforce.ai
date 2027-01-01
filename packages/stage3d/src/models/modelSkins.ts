/**
 * THE SKELETONS OF A glTF DOCUMENT, judged from its JSON. Every shape that hangs on a skeleton gets one of its own in each copy of the
 * model, and all its joints are moved for every frame, so they are counted once for each shape.
 */

import { drawnPrimitives, gltfEntry, isObject, type GltfObject, type GltfSource } from './mesh/gltfDocument';
import { instancingOf, type MeshCounts, type UsedNode } from './modelCounts';
import { ModelRefused, withinFileTotals, type FileKind } from './modelLimits';

/** Whether a node's mesh hangs on a skeleton. Copies drawn as GPU instances do not. */
export const isSkinned = (node: GltfObject): boolean => node.skin !== undefined && node.mesh !== undefined && !instancingOf(node);

/** A skin's joints, as indices of nodes. */
export const jointsOf = (skin: GltfObject | undefined): readonly number[] => (Array.isArray(skin?.joints) ? skin.joints as number[] : []);

/**
 * Refuse an office that holds anything with a skeleton or morph targets. No file written here does: a model is embedded in the shape the
 * room draws it in. So an office has no such work to do, and a model that came in with it is left out like one over a limit.
 */
export function refuseMoving(used: readonly UsedNode[], meshes: readonly MeshCounts[]): void {
  const actual = used.filter(({ node }) => isSkinned(node) || (typeof node.mesh === 'number' && meshes[node.mesh]?.moves)).length;
  if (actual > 0) throw new ModelRefused('moving-in-office', { actual, limit: 0 });
}

/** Each joint is a node, in a new model (`shown`) another one of the scene, and has its matrix when the skin gives any. */
function isSound(source: GltfSource, skin: GltfObject, shown: ReadonlySet<unknown> | null): boolean {
  const joints = jointsOf(skin);
  const matrices = gltfEntry(source.accessors, skin.inverseBindMatrices);
  return joints.length > 0 && joints.every((joint) => gltfEntry(source.nodes, joint))
    && (!shown || (new Set(joints).size === joints.length && joints.every((joint) => shown.has(joint))))
    && (skin.inverseBindMatrices === undefined || (matrices?.type === 'MAT4' && Number(matrices.count) >= joints.length));
}

/** Each vertex of the mesh says which joints it follows and how much. */
function isWeighted(source: GltfSource, mesh: GltfObject | undefined): boolean {
  return drawnPrimitives(source, mesh).every(({ attributes }) => {
    const lists = isObject(attributes) ? attributes : {};
    const count = gltfEntry(source.accessors, lists.POSITION)?.count;
    return [lists.JOINTS_0, lists.WEIGHTS_0].every((index) => {
      const list = gltfEntry(source.accessors, index);
      return list?.type === 'VEC4' && list.count === count;
    });
  });
}

/** Refuse a skeleton that cannot be built, and more joints than can be moved for every frame. */
export function checkSkins(source: GltfSource, used: readonly UsedNode[], kind: FileKind): void {
  const shown = kind === 'model' ? new Set<unknown>(used.map(({ index }) => index)) : null;
  const skins = new Map<unknown, number>();
  const meshes = new Map<unknown, number>();
  let moved = 0;
  for (const { node } of used) {
    if (!isSkinned(node)) continue;
    const skin = gltfEntry(source.skins, node.skin);
    const mesh = gltfEntry(source.meshes, node.mesh);
    if (!skin || !mesh) throw new ModelRefused('malformed');
    const joints = skins.get(node.skin) ?? jointsOf(skin).length;
    const shapes = meshes.get(node.mesh) ?? drawnPrimitives(source, mesh).length;
    moved += joints * Math.max(1, shapes);
    // Counted before it is looked at, so no more of them are.
    withinFileTotals({ joints: moved }, kind);
    if (!skins.has(node.skin) && !isSound(source, skin, shown)) throw new ModelRefused('malformed');
    if (!meshes.has(node.mesh) && !isWeighted(source, mesh)) throw new ModelRefused('malformed');
    skins.set(node.skin, joints);
    meshes.set(node.mesh, shapes);
  }
}
