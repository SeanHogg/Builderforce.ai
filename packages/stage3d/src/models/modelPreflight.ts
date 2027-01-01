/**
 * THE CHECKS BEFORE ANY GEOMETRY IS BUILT. A glTF document says in its JSON how many nodes, triangles and pictures it has and where
 * they live, so everything the limits ask is answered from the JSON and the picture headers; a mesh format is counted from its text.
 * Nothing here decodes a vertex, loads a picture or follows an address. What is counted is the work a loader will do, not the size of
 * the file: a list is loaded whole however little of it is used.
 */

import {
  accessorNumbers, gltfEntry, gltfList, gltfSource, isObject, pointsOf, primitivesOf, triangleCountOf, type GltfObject, type GltfSource,
} from './mesh/gltfDocument';
import { nodeChildren, sceneRoots } from './mesh/gltfTriangles';
import { STEP_ITEMS, type Steps } from './mesh/steps';
import { asciiStlCountSteps, binaryStlCount, objCountSteps } from './mesh/triangles';
import { containersOf, countMeshes, countScene, targetsOf, usedNodes, type UsedNode } from './modelCounts';
import { isOverLimit, ModelRefused, withinFileTotals, withinModelLimit, type FileKind, type ModelWarning } from './modelLimits';
import { checkImages } from './modelPictures';
import { checkSkins, refuseMoving } from './modelSkins';
import { numbersRead } from './twin/officeLoads';
import { modelIdsIn, twinSceneIn } from './twin/twinFile';

export interface GltfFacts {
  triangles: number;
  nodes: number;
  /** Its parts when it stands as one model: `nodes` without the containers around all of it. */
  partsAsOne: number;
  /** Why an office may not stand as one piece; null for one that may, and for any other file. */
  overAsPiece: ModelRefused | null;
  textures: number;
  /** Pixels its pictures keep in memory together (`checkImages`). */
  pixels: number;
  warnings: ModelWarning[];
}

/** Compressed data three reads only with a separate decoder, which this engine does not ship. Refused even as an option. */
const COMPRESSED = new Set(['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu']);
/** What a file may REQUIRE: the extensions `GLTFLoader` reads on its own. */
export const READABLE: ReadonlySet<string> = new Set([
  'KHR_lights_punctual', 'KHR_materials_anisotropy', 'KHR_materials_clearcoat', 'KHR_materials_dispersion', 'KHR_materials_emissive_strength',
  'KHR_materials_ior', 'KHR_materials_iridescence', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_transmission',
  'KHR_materials_unlit', 'KHR_materials_volume', 'KHR_mesh_quantization', 'KHR_texture_transform', 'EXT_materials_bump',
  'EXT_mesh_gpu_instancing', 'EXT_texture_webp',
]);

const names = (value: unknown): string[] => (Array.isArray(value) ? (value as unknown[]).filter((name): name is string => typeof name === 'string') : []);

/** Refuse a document that asks for anything outside itself. Extensions may carry addresses too, so the whole tree is searched. */
function* refuseExternal(document: GltfObject): Steps<void> {
  const pending: unknown[] = [document];
  let looked = 0;
  for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
    looked += 1;
    if (looked % STEP_ITEMS === 0) yield;
    if (Array.isArray(value)) {
      for (const entry of value as unknown[]) if (typeof entry === 'object' && entry) pending.push(entry);
    } else if (isObject(value)) {
      if (typeof value.uri === 'string' && value.uri && !/^data:/i.test(value.uri)) throw new ModelRefused('external-reference');
      for (const key in value) {
        const entry = value[key];
        // `extras` is the author's own notes: nothing reads an address from there.
        if (key !== 'extras' && typeof entry === 'object' && entry) pending.push(entry);
      }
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
export function refuseTangledNodes(nodes: readonly GltfObject[], roots: readonly number[]): void {
  const parents = new Uint8Array(nodes.length);
  for (const index of [...nodes.flatMap(nodeChildren), ...roots]) {
    if (!nodes[index] || parents[index]) throw new ModelRefused('malformed');
    parents[index] = 1;
  }
}

/**
 * The accessors of morph targets: the only ones an exporter leaves without data, for a target that moves nothing. A new model's targets
 * are counted before they are looked at. What a stored one shows of them is held to `MODEL_LIMITS.vertices`.
 */
function* morphAccessors({ meshes }: GltfSource, kind: FileKind): Steps<ReadonlySet<unknown>> {
  const named = new Set<unknown>();
  let looked = 0;
  for (const mesh of meshes) {
    for (const primitive of primitivesOf(mesh)) {
      const targets = targetsOf(primitive);
      if (kind === 'model') withinModelLimit('targets', targets.length);
      for (const target of targets) {
        looked += 1;
        if (looked % STEP_ITEMS === 0) yield;
        if (isObject(target)) for (const name in target) named.add(target[name]);
      }
    }
  }
  return named;
}

/** Every accessor has a whole count and data behind it, and neither one nor all of them ask for more memory than a model may. */
function* checkAccessors(source: GltfSource, kind: FileKind): Steps<void> {
  const mayBeEmpty = yield* morphAccessors(source, kind);
  let total = 0;
  for (const [index, accessor] of source.accessors.entries()) {
    if (index % STEP_ITEMS === STEP_ITEMS - 1) yield;
    const asked = accessorNumbers(accessor);
    const hasData = asked === 0 || accessor.bufferView !== undefined || isObject(accessor.sparse) || mayBeEmpty.has(index);
    if (asked === null || !hasData) throw new ModelRefused('malformed');
    withinModelLimit('points', Number(accessor.count));
    // It changes some of the list's own entries, each once.
    if (isObject(accessor.sparse) && !(Number(accessor.sparse.count) <= Number(accessor.count))) throw new ModelRefused('malformed');
    total += asked;
  }
  withinModelLimit('numbers', total);
}

/** Every shape that lists triangles has points to take them from. */
function checkPoints(source: GltfSource): void {
  const empty = source.meshes.flatMap(primitivesOf).some((primitive) =>
    pointsOf(source, primitive) <= 0 && triangleCountOf(primitive.mode, Number(gltfEntry(source.accessors, primitive.indices)?.count) || 0) > 0);
  if (empty) throw new ModelRefused('malformed');
}

/** How a file is to be judged. Both are the caller's word: nothing in a file says it of itself. */
export interface JudgedAs {
  /** It was accepted before, so it is held to the limits it was accepted under, not to those for a new one. */
  stored?: boolean;
  /** It is to stand as one piece, so it is held to the limits of one model also when it says it holds many. */
  asPiece?: boolean;
}

/** Containers an export puts around one model that do not count as its depth: eight nested pieces' own, and the ones at rest. */
const AROUND = 10;

/** The refusal of a check, or null when it passes. */
function* refusalIn(check: () => Steps<unknown>): Steps<ModelRefused | null> {
  try {
    yield* check();
    return null;
  } catch (error) {
    if (error instanceof ModelRefused) return error;
    throw error;
  }
}

/** Judge a glTF document, stopping between the checks. Throws `ModelRefused`; what it returns is what the file really holds. */
export function* checkGltf(document: GltfObject, bin: Uint8Array | null, as: JudgedAs = {}): Steps<CheckedGltf> {
  const twin = twinSceneIn(document);
  try {
    return yield* judged(document, bin, twin, as);
  } catch (error) {
    // Too much for one model is no fault of a file that is an office to a newer version.
    if (twin && !twin.readable && isOverLimit(error)) throw new ModelRefused('newer-twin', {}, { cause: error });
    throw error;
  }
}

export interface CheckedGltf {
  source: GltfSource;
  roots: readonly number[];
  facts: GltfFacts;
}

function* judged(document: GltfObject, bin: Uint8Array | null, twin: ReturnType<typeof twinSceneIn>, { stored = false, asPiece = false }: JudgedAs): Steps<CheckedGltf> {
  yield* refuseExternal(document);
  refuseUnreadable(document);
  yield;
  // An arrangement of ours holds many models: the file is judged as a whole, and each model in it as one.
  const ours = twin?.readable ?? false;
  const one: FileKind = stored ? 'stored' : 'model';
  const kind: FileKind = ours && !asPiece ? 'file' : one;
  // Our own containers come on top of the parts a model may have, so those of a file of ours are only known when all is counted.
  const judge = (nodes: number): void => withinFileTotals({ nodes }, ours ? 'file' : kind);
  const nodes = gltfList(document, 'nodes');
  judge(nodes.length);
  const roots = sceneRoots(document);
  refuseTangledNodes(nodes, roots);
  yield;
  const source = gltfSource(document, bin);
  if (source.buffers.includes(null)) throw new ModelRefused('malformed');
  yield;
  yield* checkAccessors(source, kind);
  if (kind === 'model') checkPoints(source);
  yield;
  const used = usedNodes(nodes, roots, twin && kind === 'file' ? modelIdsIn(twin.raw) : new Set());
  const meshes = yield* countMeshes(source);
  if (kind === 'file') refuseMoving(used, meshes);
  yield;
  const { triangles, vertices, nodes: parts, depth, skipped } = yield* countScene(source, used, judge, meshes);
  withinFileTotals({ triangles, vertices }, kind);
  judge(parts);
  // Told now, so the office opens without the models that are too much, and not when its models are read.
  if (kind === 'file') withinModelLimit('numbers', yield* numbersRead(source, used));
  if (triangles === 0) throw new ModelRefused('no-geometry');
  yield;
  const around = containersOf(source, roots);
  const asOne = { nodes: parts - around, depth: depth - (ours ? Math.min(around, AROUND) : 0) };
  const textures = yield* checkWhole(source, used, ours && asPiece ? asOne : { depth }, kind);
  const overAsPiece = kind === 'file' ? yield* refusalIn(() => checkWhole(source, used, asOne, one)) : null;
  const warnings: ModelWarning[] = [
    ...(gltfList(document, 'animations').length ? ['animation-ignored' as const] : []),
    ...(names(document.extensionsUsed).includes('KHR_lights_punctual') ? ['lights-ignored' as const] : []),
    ...(skipped ? ['primitive-skipped' as const] : []),
  ];
  return { source, roots, facts: { triangles, nodes: parts, partsAsOne: asOne.nodes, overAsPiece, textures: textures.listed, pixels: textures.kept, warnings } };
}

/** What is asked of everything together, by the limits of one kind of file. */
function* checkWhole(source: GltfSource, used: readonly UsedNode[], totals: { nodes?: number; depth: number }, kind: FileKind): ReturnType<typeof checkImages> {
  withinFileTotals(totals, kind);
  checkSkins(source, used, kind);
  yield;
  return yield* checkImages(source, kind);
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
