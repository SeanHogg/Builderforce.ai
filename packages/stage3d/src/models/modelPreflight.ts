/**
 * THE CHECKS BEFORE ANY GEOMETRY IS BUILT. A glTF document says in its JSON how many nodes, triangles and pictures it has and where
 * they live, so everything the limits ask is answered from the JSON and the picture headers; a mesh format is counted from its text.
 * Nothing here decodes a vertex, loads a picture or follows an address.
 */

import { imageHeader, type ImageSize } from './imageSize';
import { dataUriBytes } from './mesh/glbContainer';
import {
  accessorNumbers, bufferViewBytes, cornersOf, drawnPrimitives, gltfEntry, gltfList, gltfSource, isObject, primitivesOf, triangleCountOf, TRIANGLES,
  type GltfObject, type GltfSource,
} from './mesh/gltfDocument';
import { nodeChildren, sceneRoots } from './mesh/gltfTriangles';
import type { Steps } from './mesh/steps';
import { asciiStlCountSteps, binaryStlCount, objCountSteps } from './mesh/triangles';
import { ModelRefused, withinModelLimit, withinPictureLimit, type ModelWarning } from './modelLimits';
import { twinSceneIn } from './twin/twinFile';

export interface GltfFacts {
  triangles: number;
  nodes: number;
  /** Its parts when it stands as one model: `nodes` without the containers around all of it. */
  partsAsOne: number;
  textures: number;
  warnings: ModelWarning[];
}

/** What a file's nodes are held to: one model's limit, or that of a whole arrangement of ours. */
type NodeLimit = 'nodes' | 'fileNodes';

/** Compressed data three reads only with a separate decoder, which this engine does not ship. Refused even as an option. */
const COMPRESSED = new Set(['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu']);
/** What a file may REQUIRE: the extensions `GLTFLoader` reads on its own. */
const READABLE = new Set([
  'KHR_lights_punctual', 'KHR_materials_anisotropy', 'KHR_materials_clearcoat', 'KHR_materials_dispersion', 'KHR_materials_emissive_strength',
  'KHR_materials_ior', 'KHR_materials_iridescence', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_transmission',
  'KHR_materials_unlit', 'KHR_materials_volume', 'KHR_mesh_quantization', 'KHR_texture_transform', 'EXT_materials_bump',
  'EXT_mesh_gpu_instancing', 'EXT_texture_webp',
]);

const names = (value: unknown): string[] => (Array.isArray(value) ? (value as unknown[]).filter((name): name is string => typeof name === 'string') : []);

/** Refuse a document that asks for anything outside itself. Extensions may carry addresses too, so the whole tree is searched. */
function refuseExternal(document: GltfObject): void {
  const pending: unknown[] = [document];
  for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
    if (Array.isArray(value)) {
      for (const entry of value as unknown[]) if (typeof entry === 'object' && entry) pending.push(entry);
    } else if (isObject(value)) {
      if (typeof value.uri === 'string' && value.uri && !/^data:/i.test(value.uri)) throw new ModelRefused('external-reference');
      // `extras` is the author's own notes: nothing reads an address from there.
      for (const [key, entry] of Object.entries(value)) if (key !== 'extras' && typeof entry === 'object' && entry) pending.push(entry);
    }
  }
}

function refuseUnreadable(document: GltfObject): void {
  const used = names(document.extensionsUsed);
  const required = names(document.extensionsRequired);
  const subject = [...used, ...required].find((name) => COMPRESSED.has(name)) ?? required.find((name) => !READABLE.has(name));
  if (subject) throw new ModelRefused('unsupported-extension', { subject });
}

/** Every node has one parent at most and no node is above itself: the only shape glTF allows, and the only one a loader survives. */
function refuseTangledNodes(nodes: readonly GltfObject[], roots: readonly number[]): void {
  const parents = new Uint8Array(nodes.length);
  for (const index of [...nodes.flatMap(nodeChildren), ...roots]) {
    if (!nodes[index] || parents[index]) throw new ModelRefused('malformed');
    parents[index] = 1;
  }
}

/** The nodes the scene really uses. With one parent each, a walk from the roots ends. */
function usedNodes(nodes: readonly GltfObject[], roots: readonly number[]): GltfObject[] {
  const used: GltfObject[] = [];
  const pending = [...roots];
  for (let index = pending.pop(); index !== undefined; index = pending.pop()) {
    used.push(nodes[index]!);
    pending.push(...nodeChildren(nodes[index]!));
  }
  return used;
}

/** The lists that say where each copy of a node's mesh stands, or null for a node without GPU instancing. */
export function instancingOf(node: GltfObject): GltfObject | null {
  const instancing = isObject(node.extensions) ? node.extensions.EXT_mesh_gpu_instancing : undefined;
  return isObject(instancing) && isObject(instancing.attributes) ? instancing.attributes : null;
}

/** How many copies of its mesh GPU instancing has a node draw, or null for a node that draws it itself. Each list must say as many. */
export function copiesOf(source: GltfSource, node: GltfObject): number | null {
  const counts = Object.values(instancingOf(node) ?? {}).map((accessor) => Number(gltfEntry(source.accessors, accessor)?.count) || 0);
  const first = counts[0];
  if (first === undefined) return null;
  if (counts.some((count) => count !== first)) throw new ModelRefused('malformed');
  return first;
}

/**
 * How many containers stand alone around all the rest, from a lone root inward. Storing, placing and exporting a model each put some
 * around it, so they are not parts of it.
 */
export function containersAround<Node>(roots: readonly Node[], childrenOf: (node: Node) => readonly Node[], draws: (node: Node) => boolean): number {
  let count = 0;
  for (let level = roots; level.length === 1 && !draws(level[0]!); level = childrenOf(level[0]!)) count += 1;
  return count;
}

/**
 * How many parts a node's mesh adds to the node itself, for an import and for an export alike: each copy has every primitive as a part
 * of its own; without copies the first primitive is the node's own shape.
 */
export const partsBeside = (primitives: number, copies: number | null): number => (copies === null ? Math.max(0, primitives - 1) : primitives * copies);

const targetsOf = (primitive: GltfObject): unknown[] => (Array.isArray(primitive.targets) ? primitive.targets as unknown[] : []);

/** The vertices one use of a primitive places: its own, and as many again for each morph target. */
function verticesOf(source: GltfSource, primitive: GltfObject): number {
  const position = isObject(primitive.attributes) ? gltfEntry(source.accessors, primitive.attributes.POSITION) : undefined;
  return (Number(position?.count) || 0) * (1 + targetsOf(primitive).length);
}

/**
 * Count what the used nodes draw, with every copy a part. A primitive without a triangle is no part, but what the file lists is held to
 * `most` too, as soon as it is reached.
 */
function countGeometry(source: GltfSource, used: readonly GltfObject[], most: NodeLimit): Pick<GltfFacts, 'triangles' | 'nodes'> & { vertices: number; skipped: boolean } {
  const meshes = gltfList(source.document, 'meshes').map((mesh) => ({ primitives: primitivesOf(mesh), drawn: drawnPrimitives(source, mesh).length }));
  let triangles = 0;
  let vertices = 0;
  let written = used.length;
  let nodes = used.length;
  let skipped = false;
  for (const node of used) {
    const { primitives, drawn } = (typeof node.mesh === 'number' ? meshes[node.mesh] : undefined) ?? { primitives: [], drawn: 0 };
    const copies = copiesOf(source, node);
    const instances = Math.max(1, copies ?? 1);
    written += partsBeside(primitives.length, null);
    withinModelLimit(most, written);
    nodes += partsBeside(drawn, copies);
    for (const primitive of primitives) {
      const corners = cornersOf(source, primitive);
      triangles += triangleCountOf(primitive.mode, corners) * instances;
      vertices += verticesOf(source, primitive) * instances;
      skipped ||= typeof primitive.mode === 'number' && primitive.mode < TRIANGLES;
    }
  }
  return { triangles, vertices, nodes, skipped };
}

/** The accessors of morph targets: the only ones an exporter leaves without data, for a target that moves nothing. */
function morphAccessors(document: GltfObject): ReadonlySet<unknown> {
  const primitives = gltfList(document, 'meshes').flatMap(primitivesOf);
  return new Set(primitives.flatMap(targetsOf).filter(isObject).flatMap((target) => Object.values(target)));
}

/** Every accessor has a whole count and data behind it, and neither one nor all of them ask for more memory than a model may. */
function checkAccessors(source: GltfSource): void {
  const mayBeEmpty = morphAccessors(source.document);
  let total = 0;
  source.accessors.forEach((accessor, index) => {
    const asked = accessorNumbers(accessor);
    if (asked === null || (accessor.bufferView === undefined && !isObject(accessor.sparse) && !mayBeEmpty.has(index))) throw new ModelRefused('malformed');
    withinModelLimit('points', Number(accessor.count));
    total += asked;
  });
  withinModelLimit('numbers', total);
}

/** The bytes of an image the file embeds, or null when it has none. */
export function embeddedImage(source: GltfSource, image: GltfObject): Uint8Array | null {
  return typeof image.uri === 'string' && image.uri ? dataUriBytes(image.uri)?.bytes ?? null : bufferViewBytes(source, image.bufferView);
}

function* checkImages(source: GltfSource): Steps<number> {
  const images = gltfList(source.document, 'images');
  withinModelLimit('images', images.length);
  /** By buffer view: a picture listed again is not looked at again. */
  const known = new Map<unknown, ImageSize>();
  const sizes: ImageSize[] = [];
  for (const image of images) {
    const stored = typeof image.uri === 'string' && image.uri ? null : image.bufferView;
    let size = stored === null ? undefined : known.get(stored);
    if (!size) {
      const bytes = embeddedImage(source, image);
      const header = bytes && imageHeader(bytes);
      if (!header) throw new ModelRefused('unreadable-texture');
      withinModelLimit('texture', Math.max(header.width, header.height));
      size = header;
      if (stored !== null) known.set(stored, header);
      yield;
    }
    sizes.push(size);
  }
  withinPictureLimit(sizes);
  return sizes.length;
}

/** Judge a glTF document, stopping between the checks. Throws `ModelRefused`; what it returns is what the file really holds. */
export function* checkGltf(document: GltfObject, bin: Uint8Array | null): Steps<{ source: GltfSource; roots: number[]; facts: GltfFacts }> {
  refuseExternal(document);
  refuseUnreadable(document);
  yield;
  const nodes = gltfList(document, 'nodes');
  // An arrangement of ours holds many models: the file is judged as a whole here, and each model where it is read (`readModelParts`).
  const most: NodeLimit = twinSceneIn(document)?.readable ? 'fileNodes' : 'nodes';
  withinModelLimit(most, nodes.length);
  const roots = sceneRoots(document);
  refuseTangledNodes(nodes, roots);
  yield;
  const source = gltfSource(document, bin);
  if (source.buffers.includes(null)) throw new ModelRefused('malformed');
  yield;
  checkAccessors(source);
  yield;
  const { triangles, vertices, nodes: parts, skipped } = countGeometry(source, usedNodes(nodes, roots), most);
  withinModelLimit('triangles', triangles);
  withinModelLimit('vertices', vertices);
  withinModelLimit(most, parts);
  if (triangles === 0) throw new ModelRefused('no-geometry');
  yield;
  const warnings: ModelWarning[] = [
    ...(gltfList(document, 'animations').length ? ['animation-ignored' as const] : []),
    ...(names(document.extensionsUsed).includes('KHR_lights_punctual') ? ['lights-ignored' as const] : []),
    ...(skipped ? ['primitive-skipped' as const] : []),
  ];
  const around = containersAround(roots, (index) => nodeChildren(nodes[index]!), (index) => nodes[index]!.mesh !== undefined);
  const textures = yield* checkImages(source);
  return { source, roots, facts: { triangles, nodes: parts, partsAsOne: parts - around, textures, warnings } };
}

/** Refuse an STL with too many facets before reading one. `text`: null for a binary file. */
export function* checkStl(data: ArrayBuffer, text: string | null): Steps<void> {
  const facets = text === null ? binaryStlCount(data) : yield* asciiStlCountSteps(text);
  withinModelLimit('triangles', facets);
}

/** Refuse an OBJ whose faces fan into too many triangles before reading one. */
export function* checkObj(text: string): Steps<void> {
  const triangles = yield* objCountSteps(text);
  withinModelLimit('triangles', triangles);
}
