/**
 * WHICH MODELS OF AN OFFICE FIT INTO ONE FILE. What each embedded model adds is counted as an import counts the whole (`countScene`,
 * `withinFileTotals`), and the models are taken from the smallest up, so as many as possible stay. What a model reads is only looked at
 * once its parts are within a model's limit, and for no more models than a room has pieces, so the work has a limit too.
 */

import { MAX_FURNITURE } from '@builderforce/creation-canvas-contract';
import { imageHeader, type ImageSize } from '../imageSize';
import { accessorNumbers, drawnPrimitives, gltfEntry, isObject, type GltfSource } from '../mesh/gltfDocument';
import { STEP_ITEMS, type Steps } from '../mesh/steps';
import { countMeshes, countScene, instancingOf, type SceneCounts, type UsedNode } from '../modelCounts';
import { isOverLimit, MODEL_LIMITS, pictureTotals, withinFileTotals, withinModelLimit, type PictureTotals } from '../modelLimits';
import { embeddedImage, noteWay, picturesShown, storedPicture, type ShownPicture } from '../modelPictures';
import { refuseMoving } from '../modelSkins';
import { ATTRIBUTES } from '../packedNodes';
import { twinExtrasOf } from './twinFile';

/** How a model's reader takes a list of a shape: one that is taken in two ways is read twice (`twinMeshRead.ts`). It takes no others; a renderer does. */
const TAKEN: Readonly<Record<string, string>> = { POSITION: 'numbers', NORMAL: 'directions', TEXCOORD_0: 'numbers', COLOR_0: 'numbers' };

/** Each list by its index, with the ways it is taken in: none for one only a renderer takes. */
type Lists = Map<unknown, Set<string>>;

function take(lists: Lists, index: unknown, ways: Iterable<string>): void {
  const seen = lists.get(index) ?? new Set<string>();
  lists.set(index, seen);
  for (const way of ways) seen.add(way);
}

/** What some nodes need of the document, as indices into its lists. */
export interface Needs {
  accessors: Lists;
  materials: Set<unknown>;
  textures: Set<unknown>;
  /** Each image with the ways it is shown in. */
  images: Map<unknown, Set<string>>;
}

/** Finds what nodes of an office need: the lists and materials of what they draw. Each mesh and each material is looked through once, for all that is asked. */
export function needsReader(source: GltfSource): (used: readonly UsedNode[]) => Steps<Needs> {
  const meshes = new Map<unknown, Pick<Needs, 'accessors' | 'materials'>>();
  const pictures = new Map<unknown, ShownPicture[]>();
  let looked = 0;
  function* walked(items: number): Steps<void> {
    looked += items;
    if (looked < STEP_ITEMS) return;
    looked = 0;
    yield;
  }

  function* inMesh(index: unknown): Steps<Pick<Needs, 'accessors' | 'materials'>> {
    const known = meshes.get(index);
    if (known) return known;
    const needs = { accessors: new Map() as Lists, materials: new Set<unknown>() };
    for (const { attributes, indices, material } of drawnPrimitives(source, gltfEntry(source.meshes, index))) {
      if (indices !== undefined) take(needs.accessors, indices, ['corners']);
      for (const name of isObject(attributes) ? ATTRIBUTES : []) {
        const list = (attributes as Record<string, unknown>)[name];
        const way = TAKEN[name];
        if (list !== undefined) take(needs.accessors, list, way ? [way] : []);
      }
      needs.materials.add(material);
      yield* walked(ATTRIBUTES.length);
    }
    meshes.set(index, needs);
    return needs;
  }
  const inMaterial = (index: unknown): ShownPicture[] => {
    const known = pictures.get(index) ?? picturesShown(source, gltfEntry(source.materials, index) ?? {});
    pictures.set(index, known);
    return known;
  };

  return function* (used) {
    const needs: Needs = { accessors: new Map(), materials: new Set(), textures: new Set(), images: new Map() };
    for (const { node } of used) for (const index of Object.values(instancingOf(node) ?? {})) take(needs.accessors, index, ['numbers']);
    for (const index of new Set(used.map(({ node }) => node.mesh))) {
      const { accessors, materials } = yield* inMesh(index);
      for (const [list, ways] of accessors) take(needs.accessors, list, ways);
      for (const material of materials) needs.materials.add(material);
      yield* walked(accessors.size + materials.size);
    }
    for (const index of needs.materials) {
      for (const { texture, image, way } of inMaterial(index)) {
        needs.textures.add(texture);
        noteWay(needs.images, image, way);
      }
      yield* walked(1);
    }
    return needs;
  };
}

interface Picture extends ImageSize {
  bytes: number;
}

/** A picture's size by its index; one that cannot be read has none, and is told of when the file is judged. */
function picturesIn(source: GltfSource): (index: unknown) => Picture {
  const known = new Map<unknown, Picture>();
  return (index) => {
    const image = gltfEntry(source.images, index);
    if (!image) return { width: 0, height: 0, bytes: 0 };
    const stored = storedPicture(image);
    const seen = known.get(stored);
    if (seen) return seen;
    const bytes = embeddedImage(source, image);
    const { width, height } = (bytes && imageHeader(bytes)) ?? { width: 0, height: 0 };
    const picture = { width, height, bytes: bytes?.byteLength ?? 0 };
    known.set(stored, picture);
    return picture;
  };
}

/** What nodes read and show, however often they show it. */
interface Content {
  /** Numbers copied to read them as one model: each list once for each way it is taken in, and each picture. */
  numbers: number;
  /** Each picture by its image, with the ways it is shown in. */
  images: ReadonlyMap<unknown, { size: ImageSize; ways: ReadonlySet<string> }>;
  pixels: number;
}

/** Counts what nodes read. Models that show the same are counted once, and are given the very same answer. */
function contentReader(source: GltfSource): (nodes: readonly UsedNode[]) => Steps<Content> {
  const pictureAt = picturesIn(source);
  const needsOf = needsReader(source);
  const known = new Map<string, Content>();
  return function* (nodes) {
    const meshes = [...new Set(nodes.map(({ node }) => node.mesh).filter((mesh) => typeof mesh === 'number'))];
    const copies = nodes.flatMap(({ node }) => Object.values(instancingOf(node) ?? {}));
    const key = JSON.stringify([meshes, copies]);
    const seen = known.get(key);
    if (seen) return seen;
    const { accessors, images } = yield* needsOf(nodes);
    // Where copies stand is read for each node that has any.
    let numbers = copies.reduce<number>((sum, index) => sum + (accessorNumbers(gltfEntry(source.accessors, index)) ?? 0), 0);
    let looked = 0;
    for (const [index, ways] of accessors) {
      looked += 1;
      if (looked % STEP_ITEMS === 0) yield;
      const accessor = gltfEntry(source.accessors, index);
      withinModelLimit('points', Number(accessor?.count) || 0);
      numbers += (accessorNumbers(accessor) ?? 0) * ways.size;
    }
    const shown = new Map<unknown, { size: ImageSize; ways: ReadonlySet<string> }>();
    const pictures = pictureTotals();
    for (const [index, ways] of images) {
      const picture = pictureAt(index);
      withinModelLimit('texture', Math.max(picture.width, picture.height));
      shown.set(index, { size: picture, ways });
      pictures.add(picture, ways.size);
      numbers += picture.bytes / 4;
    }
    const content: Content = { numbers, images: shown, pixels: pictures.pixels };
    known.set(key, content);
    return content;
  };
}

/** The used nodes by the model they belong to; those of the office itself under null. */
function byModel(source: GltfSource, used: readonly UsedNode[]): Map<unknown, UsedNode[]> {
  const groups = new Map<unknown, UsedNode[]>([[null, []]]);
  for (const one of used) {
    const id = one.body === null ? null : twinExtrasOf(source.nodes[one.body])?.model;
    const group = groups.get(id) ?? [];
    groups.set(id, group);
    group.push(one);
  }
  return groups;
}

/**
 * How many numbers reading an office's models copies, at most. Each model is read by itself, also what it shares with another. Asked once
 * the parts of all of them are within a file's limit.
 */
export function* numbersRead(source: GltfSource, used: readonly UsedNode[]): Steps<number> {
  const contentOf = contentReader(source);
  let total = 0;
  for (const [id, nodes] of byModel(source, used)) {
    if (id !== null) total += (yield* contentOf(nodes)).numbers;
    yield;
  }
  return total;
}

/** What nodes add to a file, and how much of a whole one that is: the largest part of any of its limits. */
interface Load {
  counts: SceneCounts;
  content: Content;
  share: number;
}

/** How much of a whole file nodes are by what they draw alone. */
const drawnShare = ({ nodes, triangles, vertices }: SceneCounts): number =>
  Math.max(nodes / MODEL_LIMITS.fileNodes, triangles / MODEL_LIMITS.triangles, vertices / MODEL_LIMITS.vertices);

/** Takes loads in while everything together is within what a file may have. Only what is new is added to the totals. */
function fileFiller(): (load: Load) => boolean {
  let kept = { nodes: 0, triangles: 0, vertices: 0, depth: 0, numbers: 0 };
  let pictures: PictureTotals = pictureTotals();
  const images = new Map<unknown, Set<string>>();
  const taken = new Set<Content>();
  return ({ counts, content }) => {
    const next = {
      nodes: kept.nodes + counts.nodes, triangles: kept.triangles + counts.triangles, vertices: kept.vertices + counts.vertices,
      depth: Math.max(kept.depth, counts.depth), numbers: kept.numbers + content.numbers,
    };
    const added = (taken.has(content) ? [] : [...content.images])
      .map(([index, { size, ways }]) => ({ index, size, ways: [...ways].filter((way) => !images.get(index)?.has(way)) })).filter(({ ways }) => ways.length > 0);
    const shown = pictureTotals(pictures);
    for (const { size, ways } of added) shown.add(size, ways.length);
    try {
      withinFileTotals({ ...next, images: images.size + added.filter(({ index }) => !images.has(index)).length, pictures: shown }, 'file');
      withinModelLimit('numbers', next.numbers);
    } catch (error) {
      if (isOverLimit(error)) return false;
      throw error;
    }
    kept = next;
    pictures = shown;
    taken.add(content);
    for (const { index, ways } of added) for (const way of ways) noteWay(images, index, way);
    return true;
  };
}

/** What work finds, or null when it goes over a limit on the way. */
function* withinLimits<T>(work: () => Steps<T>): Steps<T | null> {
  try {
    return yield* work();
  } catch (error) {
    if (isOverLimit(error)) return null;
    throw error;
  }
}

/** The ids of the embedded models that cannot stay, or null when the office is too much without any. */
export function* modelsTooMuch(source: GltfSource, used: readonly UsedNode[]): Steps<ReadonlySet<unknown> | null> {
  const meshes = yield* countMeshes(source);
  const contentOf = contentReader(source);
  const takes = fileFiller();

  /** What nodes draw. Null: more than any one model may, or something an office may not hold. */
  const countsOf = (nodes: readonly UsedNode[]): Steps<SceneCounts | null> => withinLimits(function* () {
    refuseMoving(nodes, meshes);
    return yield* countScene(source, nodes, () => undefined, meshes);
  });
  const loadOf = (nodes: readonly UsedNode[], counts: SceneCounts): Steps<Load | null> => withinLimits(function* () {
    const content = yield* contentOf(nodes);
    return { counts, content, share: Math.max(drawnShare(counts), content.numbers / MODEL_LIMITS.numbers, content.pixels / MODEL_LIMITS.filePixels) };
  });

  const groups = byModel(source, used);
  const ownNodes = groups.get(null)!;
  const own = yield* countsOf(ownNodes);
  const office = own && (yield* loadOf(ownNodes, own));
  if (!office || !takes(office)) return null;
  groups.delete(null);

  const left = new Set<unknown>(groups.keys());
  const drawn: { id: unknown; nodes: readonly UsedNode[]; counts: SceneCounts }[] = [];
  for (const [id, nodes] of groups) {
    const counts = yield* countsOf(nodes);
    if (counts) drawn.push({ id, nodes, counts });
    yield;
  }
  const models: { id: unknown; load: Load }[] = [];
  for (const { id, nodes, counts } of drawn.sort((a, b) => drawnShare(a.counts) - drawnShare(b.counts)).slice(0, MAX_FURNITURE)) {
    const load = yield* loadOf(nodes, counts);
    if (load) models.push({ id, load });
    yield;
  }
  for (const { id, load } of models.sort((a, b) => a.load.share - b.load.share)) {
    if (takes(load)) left.delete(id);
    yield;
  }
  return left;
}
