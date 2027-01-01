/** THE NODES OF A PACKED GLB that are shown, with the meshes and the skeletons those nodes use and nothing else, numbered anew. */

import { gltfEntry, isObject, type GltfObject, type GltfSource } from './mesh/gltfDocument';
import { nodeChildren } from './mesh/gltfTriangles';
import type { Steps } from './mesh/steps';
import { copiesOf, INSTANCE_LISTS, instancingOf, usedNodes } from './modelCounts';
import { isSkinned, jointsOf } from './modelSkins';
import { only, type PackedBinary } from './packedBinary';
import { shownPrimitives, type ShownPrimitive } from './twin/twinMorph';

/** The lists of a shape that a renderer reads. */
export const ATTRIBUTES: readonly string[] = ['POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'TEXCOORD_1', 'TEXCOORD_2', 'TEXCOORD_3', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0'];
const PLACE = ['matrix', 'translation', 'rotation', 'scale'];
const INSTANCING = 'EXT_mesh_gpu_instancing';
/** Characters of a name that are kept: it is written on every part that has it. */
const NAME = 200;
/** Characters of an author's notes on one node that are kept: they are copied with every copy of the model. */
const NOTES = 1_000;

export const nameOf = ({ name }: GltfObject): { name?: string } => (typeof name === 'string' && name ? { name: name.slice(0, NAME) } : {});

/** The author's plain notes on a node. A list or a block in them is left out, and so is `pivot`, which the loader would move the node by. */
function notesOf({ extras }: GltfObject): { extras?: GltfObject } {
  if (!isObject(extras)) return {};
  const notes: GltfObject = {};
  let room = NOTES;
  for (const key in extras) {
    const note = extras[key];
    if (key === 'pivot' || (typeof note !== 'string' && typeof note !== 'number' && typeof note !== 'boolean')) continue;
    room -= key.length + String(note).length;
    if (room < 0) break;
    notes[key] = note;
  }
  return Object.keys(notes).length ? { extras: notes } : {};
}

/** Packs a mesh as a node shows it. Nodes that show it alike share it, but for one on a skeleton: the loader makes a mesh a skinned one for all its nodes. */
function meshPacker(source: GltfSource, binary: PackedBinary, materialOf: (index: number) => number): { meshes: GltfObject[]; of: (node: GltfObject) => Steps<number | undefined> } {
  const meshes: GltfObject[] = [];
  const shownBy = shownPrimitives(source);
  const known = new Map<readonly ShownPrimitive[], { mesh: GltfObject; still?: number; skinned?: number }>();

  const primitiveOf = (shown: ShownPrimitive): GltfObject => {
    const { primitive } = shown;
    const given = isObject(primitive.attributes) ? primitive.attributes : {};
    const attributes: GltfObject = {};
    for (const name of ATTRIBUTES) if (given[name] !== undefined) attributes[name] = binary.shaped(shown, name);
    const indices = binary.corners(primitive);
    const { material } = primitive;
    return { ...(typeof material === 'number' ? { material: materialOf(material) } : {}), ...(indices === undefined ? {} : { indices }), attributes };
  };

  return {
    meshes,
    of: function* (node) {
      const parts = yield* shownBy(node);
      if (parts.length === 0) return undefined;
      let packed = known.get(parts);
      if (!packed) {
        const primitives: GltfObject[] = [];
        for (const part of parts) {
          primitives.push(primitiveOf(part));
          yield;
        }
        packed = { mesh: { ...nameOf(gltfEntry(source.meshes, node.mesh) ?? {}), primitives } };
        known.set(parts, packed);
      }
      return packed[isSkinned(node) ? 'skinned' : 'still'] ??= meshes.push(packed.mesh) - 1;
    },
  };
}

export interface PackedNodes {
  nodes: GltfObject[];
  roots: number[];
  meshes: GltfObject[];
  skins: GltfObject[];
}

/** Pack what is under these roots, in steps. `materialOf`: the new number of a material. */
export function* packedNodes(source: GltfSource, from: readonly number[], binary: PackedBinary, materialOf: (index: number) => number): Steps<PackedNodes> {
  const used = usedNodes(source.nodes, from, new Set()).sort((a, b) => a.index - b.index);
  const nodes: GltfObject[] = used.map(() => ({}));
  const places = new Map<unknown, number>(used.map(({ index }, at) => [index, at]));
  /** A joint outside the scene moves nothing, but the skeleton needs something to stand for it. */
  const placeOf = (index: unknown): number => {
    const place = places.get(index) ?? nodes.push({}) - 1;
    places.set(index, place);
    return place;
  };
  const skins: GltfObject[] = [];
  const skeletons = new Map<unknown, number>();
  const skinOf = (index: unknown): number => {
    const known = skeletons.get(index);
    if (known !== undefined) return known;
    const skin = gltfEntry(source.skins, index);
    const matrices = skin?.inverseBindMatrices;
    const at = skins.push({ joints: jointsOf(skin).map(placeOf), ...(matrices === undefined ? {} : { inverseBindMatrices: binary.list(matrices) }) }) - 1;
    skeletons.set(index, at);
    return at;
  };
  const copiesIn = (node: GltfObject, lists: GltfObject): GltfObject => {
    const attributes: GltfObject = {};
    for (const name of INSTANCE_LISTS) if (lists[name] !== undefined) attributes[name] = binary.list(lists[name]);
    // Lists of the author's own only say how many copies there are.
    if (Object.keys(attributes).length === 0) attributes.TRANSLATION = binary.origins(copiesOf(source, node) ?? 0);
    return { [INSTANCING]: { attributes } };
  };

  const { meshes, of: meshOf } = meshPacker(source, binary, materialOf);
  for (const [at, { node }] of used.entries()) {
    const children = nodeChildren(node).map(placeOf);
    const mesh = yield* meshOf(node);
    const lists = mesh === undefined ? null : instancingOf(node);
    nodes[at] = {
      ...nameOf(node), ...only(node, PLACE), ...notesOf(node), ...(children.length ? { children } : {}), ...(mesh === undefined ? {} : { mesh }),
      ...(mesh !== undefined && isSkinned(node) ? { skin: skinOf(node.skin) } : {}),
      ...(lists ? { extensions: copiesIn(node, lists) } : {}),
    };
    yield;
  }
  return { nodes, roots: from.map(placeOf), meshes, skins };
}
