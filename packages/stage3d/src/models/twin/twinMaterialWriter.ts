/**
 * Writes an embedded model's materials whole, as an exporter plugin: every value as it was read, and each picture as the very bytes
 * it came in. `GLTFExporter` alone would draw a picture on a canvas and encode it again, and leave out what three's material lacks.
 */

import type { Material } from 'three';
import type { GLTFExporterPlugin, GLTFWriter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { TwinImage, TwinMaterial, TwinTexture } from './twinModel';

/** What an embedded model's three material stands for, with the pictures its textures name. */
export type MaterialSources = Map<Material, { material: TwinMaterial; images: readonly TwinImage[] }>;

type Entry = Record<string, unknown>;
/** The parts of the writer its types leave out. */
interface WriterInside {
  json: Record<string, Entry[] | undefined>;
  processBufferViewImage: (blob: Blob) => Promise<number>;
}

const WEBP = 'EXT_texture_webp';

export function twinMaterialWriter(sources: MaterialSources) {
  return (writer: GLTFWriter): GLTFExporterPlugin => {
    const { json } = writer as unknown as WriterInside;
    const written = new Map<TwinImage, number>();

    const add = (list: string, entry: Entry): number => (json[list] ??= []).push(entry) - 1;

    const writeImage = async (image: TwinImage): Promise<number> => {
      const known = written.get(image);
      if (known !== undefined) return known;
      const bufferView = await (writer as unknown as WriterInside).processBufferViewImage(new Blob([image.bytes as Uint8Array<ArrayBuffer>]));
      // The writer pads the view to four bytes; the picture is as long as it was.
      json.bufferViews![bufferView]!.byteLength = image.bytes.byteLength;
      const index = add('images', { bufferView, mimeType: image.mimeType });
      written.set(image, index);
      return index;
    };

    const writeTexture = async (texture: TwinTexture, images: readonly TwinImage[]): Promise<Entry> => {
      const image = images[texture.image]!;
      const source = await writeImage(image);
      const { wrap, filter } = texture;
      const sampler = wrap || filter
        ? { sampler: add('samplers', { ...(filter ? { minFilter: filter[0], magFilter: filter[1] } : {}), ...(wrap ? { wrapS: wrap[0], wrapT: wrap[1] } : {}) }) } : {};
      if (image.mimeType !== 'image/webp') return { index: add('textures', { source, ...sampler }) };
      writer.extensionsUsed[WEBP] = true;
      writer.extensionsRequired[WEBP] = true;
      return { index: add('textures', { ...sampler, extensions: { [WEBP]: { source } } }) };
    };

    return {
      async writeMaterialAsync(made, definition) {
        const from = sources.get(made);
        if (!from) return;
        const { material, images } = from;
        const textures: Partial<Record<keyof TwinMaterial['textures'], Entry>> = {};
        for (const [slot, texture] of Object.entries(material.textures) as [keyof TwinMaterial['textures'], TwinTexture][]) {
          textures[slot] = await writeTexture(texture, images);
        }
        for (const key of Object.keys(definition)) delete definition[key];
        Object.assign(definition, {
          ...(material.name ? { name: material.name } : {}),
          pbrMetallicRoughness: {
            baseColorFactor: material.color, metallicFactor: material.metalness, roughnessFactor: material.roughness,
            ...(textures.color ? { baseColorTexture: textures.color } : {}),
            ...(textures.metalRough ? { metallicRoughnessTexture: textures.metalRough } : {}),
          },
          emissiveFactor: material.emissive,
          doubleSided: material.doubleSided,
          alphaMode: material.alpha,
          // Only a cut-out material may say where it is cut.
          ...(material.alpha === 'MASK' ? { alphaCutoff: material.alphaCutoff } : {}),
          ...(textures.normal ? { normalTexture: { ...textures.normal, scale: material.textures.normal?.strength ?? 1 } } : {}),
          ...(textures.occlusion ? { occlusionTexture: { ...textures.occlusion, strength: material.textures.occlusion?.strength ?? 1 } } : {}),
          ...(textures.emissive ? { emissiveTexture: textures.emissive } : {}),
        });
      },
    };
  };
}
