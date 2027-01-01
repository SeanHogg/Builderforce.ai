/**
 * THE PICTURES OF A glTF DOCUMENT: their bytes, the size each header says, and how much memory they take together. Nothing is decoded.
 */

import { imageHeader, type ImageSize } from './imageSize';
import { dataUriBytes } from './mesh/glbContainer';
import { bufferViewBytes, gltfEntry, isObject, type GltfObject, type GltfSource } from './mesh/gltfDocument';
import { STEP_ITEMS, type Steps } from './mesh/steps';
import { MODEL_LIMITS, ModelRefused, pictureTotals, withinFileTotals, withinModelLimit, type FileKind } from './modelLimits';

const addressOf = (image: GltfObject): string | null => (typeof image.uri === 'string' && image.uri ? image.uri : null);

/** The bytes of an image the file embeds, or null when it has none. */
export function embeddedImage(source: GltfSource, image: GltfObject): Uint8Array | null {
  const address = addressOf(image);
  return address === null ? bufferViewBytes(source, image.bufferView) : dataUriBytes(address)?.bytes ?? null;
}

/** What tells one stored picture from another: two images with the same one show the same bytes. */
export const storedPicture = (image: GltfObject): unknown => addressOf(image) ?? image.bufferView;

/** The image a texture shows: the WebP one where it offers it, as the loader takes it. */
export function textureImage(texture: GltfObject | undefined): unknown {
  const webp = isObject(texture?.extensions) ? texture.extensions.EXT_texture_webp : undefined;
  return (isObject(webp) ? webp.source : undefined) ?? texture?.source;
}

/** How a texture repeats and smooths its picture when its sampler does not say, as the loader has it. */
const USUAL = Object.entries({ wrapS: 10_497, wrapT: 10_497, magFilter: 9_729, minFilter: 9_987 });
/** What a material's textures that hold colours are called; the numbers in any other one are taken as they are. */
const COLOURED: ReadonlySet<string> = new Set(['baseColorTexture', 'emissiveTexture', 'sheenColorTexture', 'specularColorTexture']);

/** Where the loader looks for a material's textures: on the material itself, in its basic block and in the extensions it reads. */
const ON_MATERIAL = ['normalTexture', 'occlusionTexture', 'emissiveTexture'];
const IN_SURFACE = ['baseColorTexture', 'metallicRoughnessTexture'];
const IN_EXTENSION: Readonly<Record<string, readonly string[]>> = {
  KHR_materials_anisotropy: ['anisotropyTexture'],
  KHR_materials_clearcoat: ['clearcoatTexture', 'clearcoatRoughnessTexture', 'clearcoatNormalTexture'],
  KHR_materials_iridescence: ['iridescenceTexture', 'iridescenceThicknessTexture'],
  KHR_materials_sheen: ['sheenColorTexture', 'sheenRoughnessTexture'],
  KHR_materials_specular: ['specularTexture', 'specularColorTexture'],
  KHR_materials_transmission: ['transmissionTexture'],
  KHR_materials_volume: ['thicknessTexture'],
  EXT_materials_bump: ['bumpTexture'],
};

/** A copy of a material with each texture the loader would take from it replaced; undefined takes one away. Nothing else is looked at. */
export function withTextures(material: GltfObject, change: (info: GltfObject, name: string) => GltfObject | undefined): GltfObject {
  const inside = (holder: GltfObject, names: readonly string[]): GltfObject => {
    const copy = { ...holder };
    for (const name of names) {
      const info = copy[name];
      if (!isObject(info)) continue;
      const changed = change(info, name);
      if (changed) copy[name] = changed; else delete copy[name];
    }
    return copy;
  };
  const copy = inside(material, ON_MATERIAL);
  if (isObject(copy.pbrMetallicRoughness)) copy.pbrMetallicRoughness = inside(copy.pbrMetallicRoughness, IN_SURFACE);
  if (isObject(copy.extensions)) {
    const extensions = { ...copy.extensions };
    for (const name in IN_EXTENSION) if (isObject(extensions[name])) extensions[name] = inside(extensions[name], IN_EXTENSION[name]!);
    copy.extensions = extensions;
  }
  return copy;
}

/** One texture a material shows, and the image on it. An image shown in two ways is kept in memory twice. */
export interface ShownPicture {
  texture: unknown;
  image: unknown;
  /** How it is repeated, smoothed and coloured. */
  way: string;
}

/** What a material shows. A texture there is not is not shown. */
export function picturesShown(source: GltfSource, material: GltfObject): ShownPicture[] {
  const shown: ShownPicture[] = [];
  withTextures(material, (info, name) => {
    const texture = gltfEntry(source.textures, info.index);
    if (texture) {
      const sampler = gltfEntry(source.samplers, texture.sampler);
      const settings = USUAL.map(([setting, usual]) => sampler?.[setting] ?? usual);
      shown.push({ texture: info.index, image: textureImage(texture), way: [...settings, COLOURED.has(name)].join() });
    }
    return info;
  });
  return shown;
}

/** Notes a picture's ways by what tells it apart. */
export function noteWay(ways: Map<unknown, Set<string>>, picture: unknown, way: string): void {
  const seen = ways.get(picture);
  if (seen) seen.add(way); else ways.set(picture, new Set([way]));
}

/** In which ways each image is shown by the materials of a document. One that is not listed is not shown. */
function* waysOf(source: GltfSource): Steps<ReadonlyMap<unknown, ReadonlySet<string>>> {
  const ways = new Map<unknown, Set<string>>();
  for (const [at, material] of source.materials.entries()) {
    for (const { image, way } of picturesShown(source, material)) noteWay(ways, image, way);
    if (at % STEP_ITEMS === STEP_ITEMS - 1) yield;
  }
  return ways;
}

/**
 * Judge every picture the document lists, and all of them together: as often as it is listed, and again for each way it is shown. Only a
 * model stored before is held to what it was held to then, each listed one once. `kept` is what they take at most, for the room's budget:
 * pixels of each stored picture once for each way it is shown, however often the file lists it (`packedGlb.ts`).
 */
export function* checkImages(source: GltfSource, kind: FileKind): Steps<{ listed: number; kept: number }> {
  const { images } = source;
  withinFileTotals({ images: images.length }, kind);
  const ways = yield* waysOf(source);
  /** A picture listed again is not looked at again. */
  const known = new Map<unknown, { size: ImageSize; ways: Set<string> }>();
  const pictures = pictureTotals();
  let bytesRead = 0;
  for (const [index, image] of images.entries()) {
    const stored = storedPicture(image);
    let picture = known.get(stored);
    if (!picture) {
      const bytes = embeddedImage(source, image);
      const header = bytes && imageHeader(bytes);
      if (!header) throw new ModelRefused('unreadable-texture');
      // Each is copied out whole, and only ones that overlap add up to more than the file.
      bytesRead += bytes.byteLength;
      if (bytesRead > MODEL_LIMITS.bytes * 2) throw new ModelRefused('malformed');
      withinModelLimit('texture', Math.max(header.width, header.height));
      picture = { size: header, ways: new Set() };
      known.set(stored, picture);
      yield;
    }
    const shown = ways.get(index) ?? new Set<string>();
    for (const way of shown) picture.ways.add(way);
    pictures.add(picture.size, kind === 'stored' ? 1 : shown.size);
  }
  withinFileTotals({ pictures }, kind);
  const kept = pictureTotals();
  for (const { size, ways: shown } of known.values()) kept.add(size, shown.size);
  return { listed: images.length, kept: kept.pixels };
}
