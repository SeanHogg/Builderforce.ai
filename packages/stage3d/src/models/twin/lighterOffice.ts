/**
 * AN OFFICE WITHOUT THE MODELS THAT ARE TOO MUCH for one file, or that an office may not hold (`refuseMoving`): the same document
 * with fewer things in it, which is then judged like any other. Nobody loses a layout for one large model in it, and is told by name
 * what is missing.
 */

import { gltfEntry, gltfList, gltfSource, isObject, type GltfObject } from '../mesh/gltfDocument';
import { nodeChildren, sceneRoots } from '../mesh/gltfTriangles';
import type { Steps } from '../mesh/steps';
import { usedNodes } from '../modelCounts';
import { textureImage } from '../modelPictures';
import { refuseTangledNodes } from '../modelPreflight';
import { numbering } from '../numbering';
import { modelsTooMuch, needsReader } from './officeLoads';
import { modelIdsIn, TWIN_EXTRAS, twinExtrasOf, twinSceneIn } from './twinFile';

/** In place of a list nothing needs any more, so the others keep their numbers. */
const EMPTY_LIST: GltfObject = { componentType: 5126, type: 'SCALAR', count: 0 };

export interface LighterOffice {
  document: GltfObject;
  /** The names of the models that were left out. */
  left: string[];
}

/** Null when the document is no office this version can read, or when it is too much without any of its models. */
export function* lighterOffice(document: GltfObject, bin: Uint8Array | null): Steps<LighterOffice | null> {
  const twin = twinSceneIn(document);
  if (!twin?.readable) return null;
  const listed = (Array.isArray(twin.raw.models) ? twin.raw.models as unknown[] : []).filter(isObject);
  const roots = sceneRoots(document);
  const all = gltfList(document, 'nodes');
  refuseTangledNodes(all, roots);
  yield;
  const source = gltfSource(document, bin);
  const before = usedNodes(all, roots, modelIdsIn(twin.raw));
  const tooMuch = yield* modelsTooMuch(source, before);
  if (!tooMuch) return null;

  const shows = (node: GltfObject): unknown => twinExtrasOf(node)?.model;
  const without = all.map((node) => (tooMuch.has(shows(node)) ? { ...node, children: [] } : node));
  const used = usedNodes(without, roots, new Set()).sort((a, b) => a.index - b.index);
  const needs = yield* needsReader(source)(used);
  yield;

  /** In the order they stand in the file. */
  const nodes = numbering((_index: number): GltfObject => ({}));
  for (const { index, node } of used) nodes.list[nodes.of(index)] = node;
  const images = numbering((index: unknown): GltfObject => gltfEntry(source.images, index) ?? {});
  const textures = source.textures.map((texture, index) => {
    const image = textureImage(texture);
    return needs.textures.has(index) && gltfEntry(source.images, image) ? { ...texture, extensions: undefined, source: images.of(image) } : {};
  });
  const still = new Set(used.map(({ node }) => shows(node)));
  // One whose place went with the model it stood in is gone too.
  const gone = new Set(before.map(({ node }) => shows(node)).filter((id) => id !== undefined && (tooMuch.has(id) || !still.has(id))));
  const shown = gltfEntry(gltfList(document, 'scenes'), document.scene ?? 0) ?? {};
  const extras = { ...(isObject(shown.extras) ? shown.extras : {}), [TWIN_EXTRAS]: { ...twin.raw, models: listed.filter(({ id }) => !gone.has(id)) } };
  return {
    left: listed.filter(({ id }) => gone.has(id)).map(({ id, name }) => (typeof name === 'string' && name ? name : String(id))),
    document: {
      ...document, scene: 0, scenes: [{ ...shown, nodes: roots.map(nodes.of), extras }],
      nodes: nodes.list.map((node) => ({ ...node, children: nodeChildren(node).map(nodes.of) })),
      // What is left has no skeleton (`refuseMoving`).
      skins: [], textures, images: images.list,
      materials: source.materials.map((material, index) => (needs.materials.has(index) ? material : {})),
      accessors: source.accessors.map((accessor, index) => (needs.accessors.has(index) ? accessor : EMPTY_LIST)),
    },
  };
}
