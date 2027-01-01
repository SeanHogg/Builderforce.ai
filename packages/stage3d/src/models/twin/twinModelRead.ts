/**
 * READING A MODEL AS PLAIN DATA out of a checked glTF document: a part of one of our own twin files, or a whole foreign file about to
 * be embedded in one. Everything is numbered in the order it is first used, so a model written and read again is equal to itself.
 */

import { Matrix4, Quaternion, Vector3 } from 'three';
import { imageHeader } from '../imageSize';
import { accessorNumbers, gltfEntry, gltfList, isObject, numbers, readFloats, readWholes, triangleCorners, triangleCountOf, TRIANGLES, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { nodeChildren } from '../mesh/gltfTriangles';
import { cornersOf, embeddedImage, instancingOf } from '../modelPreflight';
import { ModelRefused, withinModelLimit, type ModelWarning } from '../modelLimits';
import { defaultTwinMaterial, type TwinMaterial, type TwinMesh, type TwinModelParts, type TwinNode, type TwinTexture, type TwinTextureSlot } from './twinModel';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const number = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const REPEAT = 10_497;
/** How far from one a normal's length may be and still count as unit length (the exporter's own tolerance). */
const UNIT_TOLERANCE = 0.0005;

/** The same list with each key kept once, numbered by first use. */
function numbering<K, T>(make: (key: K) => T): { of: (key: K) => number; list: T[] } {
  const places = new Map<K, number>();
  const list: T[] = [];
  return {
    list,
    of: (key) => {
      const known = places.get(key);
      if (known !== undefined) return known;
      places.set(key, list.length);
      const at = list.length;
      list.push(make(key));
      return at;
    },
  };
}

/** A node's own place. glTF gives it as parts or as a matrix; either way it is kept as parts. */
export function nodePlace(node: GltfObject): Pick<TwinNode, 'position' | 'rotation' | 'scale'> {
  if (!Array.isArray(node.matrix)) {
    return {
      position: [...numbers(node.translation, 3, [0, 0, 0])] as TwinNode['position'],
      rotation: [...numbers(node.rotation, 4, [0, 0, 0, 1])] as TwinNode['rotation'],
      scale: [...numbers(node.scale, 3, [1, 1, 1])] as TwinNode['scale'],
    };
  }
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  new Matrix4().fromArray([...numbers(node.matrix, 16, new Matrix4().elements)]).decompose(position, rotation, scale);
  return { position: position.toArray(), rotation: rotation.toArray() as TwinNode['rotation'], scale: scale.toArray() };
}

/** Normals at unit length, as glTF asks. One without a direction gets one rather than none. */
function unitNormals(values: Float32Array): Float32Array {
  for (let at = 0; at < values.length; at += 3) {
    const length = Math.hypot(values[at]!, values[at + 1]!, values[at + 2]!);
    if (Math.abs(length - 1) <= UNIT_TOLERANCE) continue;
    if (length > 0) for (let part = 0; part < 3; part += 1) values[at + part]! /= length;
    else values.set([1, 0, 0], at);
  }
  return values;
}

/** What may still be read, asked before each list or picture is copied. Models read with the same one share `MODEL_LIMITS.numbers`. */
export function readingBudget(): (numbers: number) => void {
  let total = 0;
  return (numbers) => {
    total += numbers;
    withinModelLimit('numbers', total);
  };
}

export interface ReadModelOptions {
  spend?: (numbers: number) => void;
  /** A node to leave out with everything under it. */
  skip?: (node: GltfObject) => boolean;
}

/** Reads the parts of a document under the given nodes. `warn` is told of everything a plain model cannot keep. */
export function readModelParts(
  source: GltfSource, roots: readonly number[], warn: (warning: ModelWarning) => void, { spend = readingBudget(), skip = () => false }: ReadModelOptions = {},
): TwinModelParts {
  const { document } = source;
  const documentNodes = gltfList(document, 'nodes');
  const documentMeshes = gltfList(document, 'meshes');
  const documentMaterials = gltfList(document, 'materials');
  const documentTextures = gltfList(document, 'textures');
  const documentSamplers = gltfList(document, 'samplers');
  const documentImages = gltfList(document, 'images');

  const images = numbering((index: number) => {
    const bytes = embeddedImage(source, documentImages[index] ?? {});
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
    const texture = gltfEntry(documentTextures, info.index);
    const webp = isObject(texture?.extensions) ? texture.extensions.EXT_texture_webp : undefined;
    const image = (isObject(webp) ? webp.source : undefined) ?? texture?.source;
    if (typeof image !== 'number' || !documentImages[image]) return undefined;
    const sampler = gltfEntry(documentSamplers, texture?.sampler);
    const wrap: [number, number] = [number(sampler?.wrapS, REPEAT), number(sampler?.wrapT, REPEAT)];
    const strength = number(info.scale ?? info.strength, 1);
    return { image: images.of(image), ...(wrap[0] === REPEAT && wrap[1] === REPEAT ? {} : { wrap }), ...(strength === 1 ? {} : { strength }) };
  };

  const materials = numbering((index: number): TwinMaterial => {
    const material = documentMaterials[index];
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

  const meshes = numbering((primitive: GltfObject) => readMesh(source, primitive, materials.of, spend));

  const nodes: TwinNode[] = [];
  let copied = 0;
  const pending = [...roots].reverse().map((index) => ({ index, parent: null as number | null }));
  for (let next = pending.pop(); next; next = pending.pop()) {
    const node = documentNodes[next.index] ?? {};
    if (skip(node)) continue;
    if (node.skin !== undefined) warn('skin-ignored');
    const at = nodes.length;
    const made: TwinNode = { name: text(node.name), parent: next.parent, ...nodePlace(node) };
    nodes.push(made);
    const mesh = gltfEntry(documentMeshes, node.mesh);
    const drawn = (Array.isArray(mesh?.primitives) ? mesh.primitives as unknown[] : []).filter(isObject)
      .filter((primitive) => triangleCountOf(primitive.mode, cornersOf(source, primitive)) > 0);
    const copies = drawn.length ? instancePlaces(source, node, spend) : null;
    if (copies) {
      // Every copy is a part of its own here, so there may be as many as parts; its vertices were counted with the document.
      copied += copies.length * drawn.length;
      withinModelLimit('nodes', copied);
      for (const place of copies) for (const primitive of drawn) nodes.push({ name: '', parent: at, ...place, mesh: meshes.of(primitive) });
    } else if (drawn.length === 1) made.mesh = meshes.of(drawn[0]!);
    // One part per material: each further primitive is a part of its own inside this one.
    else for (const primitive of drawn) nodes.push({ name: '', parent: at, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], mesh: meshes.of(primitive) });
    for (const child of nodeChildren(node).reverse()) pending.push({ index: child, parent: at });
  }
  return { nodes, meshes: meshes.list, materials: materials.list, images: images.list };
}

/** Where each GPU instance of a node's mesh stands inside the node, or null when the node draws its mesh once. */
function instancePlaces(source: GltfSource, node: GltfObject, spend: (numbers: number) => void): Pick<TwinNode, 'position' | 'rotation' | 'scale'>[] | null {
  const attributes = instancingOf(node);
  const count = attributes && gltfEntry(source.accessors, Object.values(attributes)[0])?.count;
  if (!attributes || typeof count !== 'number') return null;
  withinModelLimit('nodes', count);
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

function readMesh(source: GltfSource, primitive: GltfObject, materialOf: (index: number) => number, spend: (numbers: number) => void): TwinMesh {
  const attributes = isObject(primitive.attributes) ? primitive.attributes : {};
  for (const index of [attributes.POSITION, attributes.NORMAL, attributes.TEXCOORD_0, attributes.COLOR_0, primitive.indices]) {
    spend(accessorNumbers(gltfEntry(source.accessors, index)) ?? 0);
  }
  const positions = readFloats(source, attributes.POSITION);
  if (!positions || positions.width !== 3) throw new ModelRefused('malformed');
  const count = positions.count;
  const indices = primitive.indices === undefined ? null : readWholes(source, primitive.indices);
  if (primitive.indices !== undefined && !indices) throw new ModelRefused('malformed');
  const plain = primitive.mode === undefined || primitive.mode === TRIANGLES;
  const corners = plain ? indices?.values : triangleCorners(primitive.mode, indices?.count ?? count, (at) => indices?.values[at] ?? at);
  if (corners?.some((corner) => corner >= count)) throw new ModelRefused('malformed');

  /** An attribute that has one entry per position, in one of the allowed widths. */
  const attribute = (name: string, widths: readonly number[]) => {
    const read = attributes[name] === undefined ? null : readFloats(source, attributes[name]);
    return read && read.count === count && widths.includes(read.width) ? read : null;
  };
  const normals = attribute('NORMAL', [3]);
  const uvs = attribute('TEXCOORD_0', [2]);
  const colors = attribute('COLOR_0', [3, 4]);
  return {
    positions: positions.values,
    ...(normals ? { normals: unitNormals(normals.values) } : {}),
    ...(uvs ? { uvs: uvs.values } : {}),
    ...(colors ? { colors: { values: colors.values, width: colors.width as 3 | 4 } } : {}),
    ...(corners ? { indices: corners } : {}),
    material: materialOf(typeof primitive.material === 'number' ? primitive.material : -1),
  };
}
