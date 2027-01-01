/**
 * READING A MODEL AS PLAIN DATA out of a checked glTF document: a part of one of our own twin files, or a whole foreign file about to
 * be embedded in one. Everything is numbered in the order it is first used, so a model written and read again is equal to itself.
 */

import { imageHeader } from '../imageSize';
import { accessorNumbers, gltfEntry, isObject, numbers, readFloats, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { nodeChildren } from '../mesh/gltfTriangles';
import type { Steps } from '../mesh/steps';
import { containersOf, copiesOf, instancingOf, partsBeside } from '../modelCounts';
import { ModelRefused, readingBudget, withinModelLimit, type ModelWarning } from '../modelLimits';
import { embeddedImage, storedPicture, textureImage } from '../modelPictures';
import { isSkinned } from '../modelSkins';
import { numbering } from '../numbering';
import { nodePlace } from './nodePlace';
import { meshReader, shapesSeen, type Shape } from './twinMeshRead';
import { defaultTwinMaterial, type TwinMaterial, type TwinMesh, type TwinModelParts, type TwinNode, type TwinTexture, type TwinTextureSlot } from './twinModel';
import { shownPrimitives } from './twinMorph';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const number = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const REPEAT = 10_497;
/** How a picture is smoothed when its sampler does not say: smaller, then larger than it is. */
const SMOOTH = [9_987, 9_729] as const;

export interface ReadModelOptions {
  spend?: (numbers: number) => void;
  /** A node to leave out with everything under it. */
  skip?: (node: GltfObject) => boolean;
}

/** Reads the parts of a document under the given nodes. `warn` is told of everything a plain model cannot keep. */
export function* readModelParts(
  source: GltfSource, roots: readonly number[], warn: (warning: ModelWarning) => void, { spend = readingBudget(), skip = () => false }: ReadModelOptions = {},
): Steps<TwinModelParts> {
  /** By what each stores, so a picture the file lists twice is kept once. */
  const pictures = new Map<unknown, GltfObject>();
  const images = numbering((stored: unknown) => {
    const bytes = embeddedImage(source, pictures.get(stored) ?? {});
    const header = bytes && imageHeader(bytes);
    if (!header) throw new ModelRefused('unreadable-texture');
    spend(bytes.byteLength / 4);
    return { mimeType: header.mimeType, bytes: bytes.slice() };
  });

  const textureOf = (info: unknown): TwinTexture | undefined => {
    if (!isObject(info)) return undefined;
    // A second set of picture coordinates, or a shifted picture, is beyond a plain model.
    if (number(info.texCoord, 0) !== 0) { warn('material-simplified'); return undefined; }
    if (isObject(info.extensions)) warn('material-simplified');
    const texture = gltfEntry(source.textures, info.index);
    const image = gltfEntry(source.images, textureImage(texture));
    if (!image) return undefined;
    const stored = storedPicture(image);
    pictures.set(stored, image);
    const sampler = gltfEntry(source.samplers, texture?.sampler);
    const wrap: [number, number] = [number(sampler?.wrapS, REPEAT), number(sampler?.wrapT, REPEAT)];
    const filter: [number, number] = [number(sampler?.minFilter, SMOOTH[0]), number(sampler?.magFilter, SMOOTH[1])];
    const strength = number(info.scale ?? info.strength, 1);
    return {
      image: images.of(stored), ...(wrap[0] === REPEAT && wrap[1] === REPEAT ? {} : { wrap }),
      ...(filter[0] === SMOOTH[0] && filter[1] === SMOOTH[1] ? {} : { filter }), ...(strength === 1 ? {} : { strength }),
    };
  };

  const materials = numbering((index: number): TwinMaterial => {
    const material = source.materials[index];
    if (!material) return defaultTwinMaterial();
    if (isObject(material.extensions) && Object.keys(material.extensions).length > 0) warn('material-simplified');
    const surface = isObject(material.pbrMetallicRoughness) ? material.pbrMetallicRoughness : {};
    const textures: TwinMaterial['textures'] = {};
    const slots: readonly [TwinTextureSlot, unknown][] = [
      ['color', surface.baseColorTexture], ['metalRough', surface.metallicRoughnessTexture],
      ['normal', material.normalTexture], ['occlusion', material.occlusionTexture], ['emissive', material.emissiveTexture],
    ];
    for (const [slot, info] of slots) {
      const texture = textureOf(info);
      if (texture) textures[slot] = texture;
    }
    return {
      name: text(material.name),
      color: [...numbers(surface.baseColorFactor, 4, [1, 1, 1, 1])] as TwinMaterial['color'],
      metalness: number(surface.metallicFactor, 1),
      roughness: number(surface.roughnessFactor, 1),
      emissive: [...numbers(material.emissiveFactor, 3, [0, 0, 0])] as TwinMaterial['emissive'],
      doubleSided: material.doubleSided === true,
      alpha: material.alphaMode === 'MASK' || material.alphaMode === 'BLEND' ? material.alphaMode : 'OPAQUE',
      // Means nothing for any other material, so it is not carried along.
      alphaCutoff: material.alphaMode === 'MASK' ? number(material.alphaCutoff, 0.5) : 0.5,
      textures,
    };
  });

  // The nodes only number the shapes they use; each is read once, after them.
  const shown = shownPrimitives(source);
  const shapeOf = shapesSeen();
  const shapes = numbering((shape: Shape) => shape);
  const around = containersOf(source, roots, skip);

  const nodes: TwinNode[] = [];
  const pending = [...roots].reverse().map((index) => ({ index, parent: null as number | null }));
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { index, parent } = next;
    const node = source.nodes[index] ?? {};
    if (skip(node)) continue;
    const at = nodes.length;
    const made: TwinNode = { name: text(node.name), parent, ...nodePlace(node) };
    nodes.push(made);
    const drawn = yield* shown(node);
    withinModelLimit('nodes', nodes.length - around + partsBeside(drawn.length, copiesOf(source, node)));
    const copies = drawn.length ? instancePlaces(source, node, warn, spend) : null;
    const posed = isSkinned(node) ? index : null;
    const [own, ...further] = drawn.map((part) => shapes.of(shapeOf(part, posed)));
    // Every copy is a part of its own here; its vertices were counted with the document.
    if (copies) for (const place of copies) for (const shape of [own!, ...further]) nodes.push({ name: '', parent: at, ...place, mesh: shape });
    else {
      // One part per material: each further primitive is a part of its own inside this one.
      if (own !== undefined) made.mesh = own;
      for (const shape of further) nodes.push({ name: '', parent: at, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], mesh: shape });
    }
    for (const child of [...nodeChildren(node)].reverse()) pending.push({ index: child, parent: at });
    yield;
  }
  const readMesh = meshReader(source, materials.of, spend);
  const meshes: TwinMesh[] = [];
  for (const shape of shapes.list) {
    meshes.push(yield* readMesh(shape));
    // A small mesh ends before its own first stop.
    yield;
  }
  return { nodes, meshes, materials: materials.list, images: images.list };
}

/** Where each GPU instance of a node's mesh stands inside the node, or null when the node draws its mesh once. */
function instancePlaces(
  source: GltfSource, node: GltfObject, warn: (warning: ModelWarning) => void, spend: (numbers: number) => void,
): Pick<TwinNode, 'position' | 'rotation' | 'scale'>[] | null {
  const attributes = instancingOf(node);
  const count = copiesOf(source, node);
  if (!attributes || count === null) return null;
  // A colour for each copy would need a material for each.
  if (attributes._COLOR_0 !== undefined) warn('material-simplified');
  const part = <T extends number[]>(name: string, otherwise: T): ((copy: number) => T) => {
    if (attributes[name] === undefined) return () => [...otherwise] as T;
    spend(accessorNumbers(gltfEntry(source.accessors, attributes[name])) ?? 0);
    const read = readFloats(source, attributes[name]);
    if (!read || read.count !== count || read.width !== otherwise.length) throw new ModelRefused('malformed');
    return (copy) => [...read.values.subarray(copy * read.width, (copy + 1) * read.width)] as T;
  };
  const position = part<TwinNode['position']>('TRANSLATION', [0, 0, 0]);
  const rotation = part<TwinNode['rotation']>('ROTATION', [0, 0, 0, 1]);
  const scale = part<TwinNode['scale']>('SCALE', [1, 1, 1]);
  return Array.from({ length: count }, (_, copy) => ({ position: position(copy), rotation: rotation(copy), scale: scale(copy) }));
}
