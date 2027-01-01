/**
 * A CHECKED glTF DOCUMENT PACKED AS ONE PLAIN GLB for the loader: only what is listed here, never what the file happens to carry. So the
 * loader builds what was counted (`modelPreflight.ts`) and nothing else: the one scene that is shown and the nodes in it, triangles
 * with the lists a renderer reads and their morph targets added in, the materials they have, each stored picture on them once, the
 * skeletons something hangs on, and short notes. All of it is numbered by first use, so nothing unused is written. No cameras, lights, animations or unknown extensions. Everything is in the binary chunk, so there is no address left to
 * fetch (the loader would fetch even a `data:` one, which a strict content policy refuses).
 */

import { imageHeader } from './imageSize';
import { glbWithRoom } from './mesh/glbContainer';
import { gltfEntry, gltfList, isObject, type GltfObject, type GltfSource } from './mesh/gltfDocument';
import type { Steps } from './mesh/steps';
import { ModelRefused } from './modelLimits';
import { embeddedImage, storedPicture, textureImage, withTextures } from './modelPictures';
import { READABLE } from './modelPreflight';
import { numbering } from './numbering';
import { only, packedBinary } from './packedBinary';
import { nameOf, packedNodes } from './packedNodes';

const SAMPLER = ['magFilter', 'minFilter', 'wrapS', 'wrapT'];
const MATERIAL = [
  'pbrMetallicRoughness', 'normalTexture', 'occlusionTexture', 'emissiveTexture', 'emissiveFactor', 'alphaMode', 'alphaCutoff', 'doubleSided',
];

interface PackedMaterials {
  /** The new number of a material. */
  of: (index: number) => number;
  lists: Readonly<Record<'materials' | 'textures' | 'samplers' | 'images', readonly GltfObject[]>>;
}

/** The materials asked for, with the textures, samplers and pictures they show and no others; each stored picture once, as a part of the binary chunk. */
function materialPacker(source: GltfSource, part: (bytes: Uint8Array) => number): PackedMaterials {
  const samplers = numbering((index: unknown) => only(gltfEntry(source.samplers, index), SAMPLER));
  /** The first image that stores each picture. */
  const first = new Map<unknown, GltfObject>();
  const images = numbering((stored: unknown): GltfObject => {
    const image = first.get(stored)!;
    const bytes = embeddedImage(source, image);
    const header = bytes && imageHeader(bytes);
    if (!header) throw new ModelRefused('unreadable-texture');
    return { ...nameOf(image), bufferView: part(bytes), mimeType: header.mimeType };
  });
  const textures = numbering((index: unknown): GltfObject => {
    const texture = gltfEntry(source.textures, index) ?? {};
    const image = gltfEntry(source.images, textureImage(texture)) ?? {};
    const stored = storedPicture(image);
    if (!first.has(stored)) first.set(stored, image);
    const sampled = gltfEntry(source.samplers, texture.sampler) ? { sampler: samplers.of(texture.sampler) } : {};
    // A WebP one too: every browser shows it, and it says what it is.
    return { ...nameOf(texture), ...sampled, source: images.of(stored) };
  });
  /** A texture that shows no picture of the file is left out, as in an export (`twinModelRead.ts`). */
  const shown = (info: GltfObject): GltfObject | undefined => (
    gltfEntry(source.images, textureImage(gltfEntry(source.textures, info.index))) ? { ...info, index: textures.of(info.index) } : undefined);
  const materials = numbering((index: number): GltfObject => {
    const material = source.materials[index];
    if (!material) return {};
    const extensions = isObject(material.extensions) ? { extensions: only(material.extensions, [...READABLE]) } : {};
    return { ...nameOf(material), ...withTextures({ ...only(material, MATERIAL), ...extensions }, shown) };
  });
  return { of: materials.of, lists: { materials: materials.list, textures: textures.list, samplers: samplers.list, images: images.list } };
}

/** The document packed as one GLB that holds only what is shown, in steps. */
export function* packedGlb(source: GltfSource, from: readonly number[]): Steps<ArrayBuffer> {
  const { document } = source;
  const binary = packedBinary(source);
  const materials = materialPacker(source, binary.part);
  const { nodes, roots, meshes, skins } = yield* packedNodes(source, from, binary, materials.of);
  const listed = new Set<unknown>(Array.isArray(document.extensionsUsed) ? document.extensionsUsed as unknown[] : []);
  const scene = gltfEntry(gltfList(document, 'scenes'), document.scene ?? 0) ?? {};
  yield;
  const packed = glbWithRoom(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ ...nameOf(scene), nodes: roots }],
    extensionsUsed: [...READABLE].filter((name) => listed.has(name) && name !== 'KHR_lights_punctual'),
    nodes, meshes, skins, ...materials.lists,
    accessors: binary.accessors, buffers: [{ byteLength: binary.length() }], bufferViews: binary.bufferViews,
  }), binary.length());
  yield;
  yield* binary.writeInto(packed.bin);
  return packed.glb;
}
