/**
 * ONE EMBEDDED MODEL, as plain data: what a twin file keeps of an uploaded model. Its parts, their places, their triangles, a basic
 * material each and the pictures as the bytes they came in, so writing and reading it again changes nothing. Y up, metres.
 */

/** Which picture a material shows, and how it repeats (glTF's own wrap codes; absent: it tiles). */
export interface TwinTexture {
  image: number;
  wrap?: [number, number];
  /** How it is drawn smaller, then larger than it is (glTF's own filter codes; absent: smoothly). Pixel art stays sharp by it. */
  filter?: [number, number];
  /** How strongly a `normal` or `occlusion` picture counts; absent: 1. */
  strength?: number;
}

/** A material's pictures, by what each one says. */
export const TWIN_TEXTURE_SLOTS = ['color', 'metalRough', 'normal', 'occlusion', 'emissive'] as const;
export type TwinTextureSlot = (typeof TWIN_TEXTURE_SLOTS)[number];

export interface TwinMaterial {
  name: string;
  /** Linear red, green, blue and opacity. */
  color: [number, number, number, number];
  metalness: number;
  roughness: number;
  emissive: [number, number, number];
  doubleSided: boolean;
  alpha: 'OPAQUE' | 'MASK' | 'BLEND';
  /** Below this opacity a `MASK` material is not drawn. */
  alphaCutoff: number;
  textures: Partial<Record<TwinTextureSlot, TwinTexture>>;
}

export interface TwinImage {
  mimeType: string;
  bytes: Uint8Array;
}

export interface TwinMesh {
  positions: Float32Array;
  /** Unit length, one per position. */
  normals?: Float32Array;
  /** Two numbers per position. */
  uvs?: Float32Array;
  /** Three or four numbers per position. */
  colors?: { values: Float32Array; width: 3 | 4 };
  indices?: Uint32Array;
  /** Index into the model's materials. */
  material: number;
}

export interface TwinNode {
  name: string;
  /** Index of the node it hangs from; null for a root. A parent always comes before its children. */
  parent: number | null;
  position: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
  mesh?: number;
}

/** The model stands on y = 0 and is centred on its origin, as it is drawn. */
export interface TwinModel {
  id: string;
  name: string;
  /** Width × height × depth in metres. */
  size: [number, number, number];
  nodes: TwinNode[];
  meshes: TwinMesh[];
  materials: TwinMaterial[];
  images: TwinImage[];
}

/** A model's parts without what identifies it. */
export type TwinModelParts = Omit<TwinModel, 'id' | 'name' | 'size'>;

/** What glTF draws when a primitive names no material. */
export const defaultTwinMaterial = (): TwinMaterial => ({
  name: '', color: [1, 1, 1, 1], metalness: 1, roughness: 1, emissive: [0, 0, 0], doubleSided: false, alpha: 'OPAQUE', alphaCutoff: 0.5, textures: {},
});
