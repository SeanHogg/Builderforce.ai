/**
 * A CHECKED glTF DOCUMENT AS A THREE TREE, through `GLTFLoader`, with its names, hierarchy, materials and extras.
 *
 * The file is packed into one plain GLB first: only the scene that is shown, no cameras, lights, animations, points or lines, and
 * every buffer in the binary chunk. So the loader builds what was counted and nothing else, and has no address left to fetch (it
 * would fetch even a `data:` buffer, which a strict content policy refuses).
 */

import { LoadingManager, TextureLoader, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { writeGlb } from './mesh/glbContainer';
import { gltfList, isObject, TRIANGLES, type GltfObject, type GltfSource } from './mesh/gltfDocument';
import { ModelRefused } from './modelLimits';

const LIGHTS = 'KHR_lights_punctual';

/** An object without the named keys. */
function without(value: GltfObject, ...keys: string[]): GltfObject {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

const withoutLights = (value: GltfObject): GltfObject =>
  (isObject(value.extensions) ? { ...value, extensions: without(value.extensions, LIGHTS) } : value);

function withTrianglesOnly(mesh: GltfObject): GltfObject {
  const primitives = Array.isArray(mesh.primitives) ? mesh.primitives as unknown[] : [];
  return { ...mesh, primitives: primitives.filter((primitive) => isObject(primitive) && (typeof primitive.mode !== 'number' || primitive.mode >= TRIANGLES)) };
}

/** Every buffer end to end, each on a four-byte boundary so its accessors stay aligned. */
function joinBuffers(buffers: GltfSource['buffers']): { bin: Uint8Array; starts: number[] } {
  const starts: number[] = [];
  let length = 0;
  for (const buffer of buffers) {
    starts.push(length);
    length += Math.ceil((buffer?.byteLength ?? 0) / 4) * 4;
  }
  const only = buffers.length === 1 ? buffers[0] : null;
  if (only) return { bin: only, starts };
  const bin = new Uint8Array(length);
  buffers.forEach((buffer, index) => { if (buffer) bin.set(buffer, starts[index]); });
  return { bin, starts };
}

/** The document packed as one GLB that holds only what is shown. */
export function packedGlb({ document, buffers }: GltfSource, roots: readonly number[]): ArrayBuffer {
  const { bin, starts } = joinBuffers(buffers);
  return writeGlb({
    ...withoutLights(without(document, 'animations', 'cameras')),
    scene: 0,
    scenes: [{ ...(gltfList(document, 'scenes')[typeof document.scene === 'number' ? document.scene : 0] ?? {}), nodes: roots }],
    nodes: gltfList(document, 'nodes').map((node) => withoutLights(without(node, 'camera'))),
    meshes: gltfList(document, 'meshes').map(withTrianglesOnly),
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: gltfList(document, 'bufferViews').map((view) => ({
      ...view, buffer: 0, byteOffset: (Number(view.byteOffset) || 0) + (starts[Number(view.buffer) || 0] ?? 0),
    })),
  }, bin);
}

/** Load a packed GLB. What the loader itself cannot read is a malformed file, not a crash of the host. */
export async function loadPackedGlb(glb: ArrayBuffer): Promise<Group> {
  const manager = new LoadingManager();
  // The document was searched for addresses already; this is the wall behind that search.
  manager.setURLModifier((url) => {
    if (!/^(data|blob):/i.test(url)) throw new ModelRefused('external-reference');
    return url;
  });
  const loader = new GLTFLoader(manager);
  // The default image loader fetches its `blob:` addresses, which the web app's content policy does not allow; an image element may.
  loader.register((parser) => {
    parser.textureLoader = new TextureLoader(manager);
    return { name: 'BUILDERFORCE_image_element' };
  });
  try {
    return (await loader.parseAsync(glb, '')).scene;
  } catch (error) {
    throw error instanceof ModelRefused ? error : new ModelRefused('malformed', {}, { cause: error });
  }
}
