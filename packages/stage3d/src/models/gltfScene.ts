/** A PACKED GLB (`packedGlb.ts`) AS A THREE TREE, through `GLTFLoader`, with its names, hierarchy, materials and notes. */

import { LoadingManager, TextureLoader, type Group, type Object3D } from 'three';
import { GLTFLoader, type GLTFLoaderPlugin, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sliceBudget } from './mesh/steps';
import { isOutOfMemory, ModelRefused } from './modelLimits';

/**
 * A loader plugin that lets the page draw and answer while nodes are built, which the loader does in one go. All nodes wait in one
 * line, and each gets its turn when the one before it has started, not when it is done: a node waits for its children, and they stand
 * behind it. So nodes are built level by level, and of two with one name the one nearer the root keeps it. Once `signal` aborts, or
 * one node cannot be built, no further one is.
 */
const slicedNodes = (signal?: AbortSignal) => (parser: GLTFParser): GLTFLoaderPlugin => {
  const budget = sliceBudget();
  let turn = Promise.resolve();
  let failure: { reason: unknown } | null = null;
  return {
    name: 'BUILDERFORCE_sliced_nodes',
    loadNode: (index: number): Promise<Object3D> => {
      turn = turn.then(async () => {
        if (budget.due()) await budget.pause();
        signal?.throwIfAborted();
        if (failure) throw failure.reason;
      });
      // The parser's own way to build a node: it asks no plugin, so this one is not called for the same node again.
      const node = turn.then(() => parser.loadNode(index));
      // The loader is told by the node itself; this only ends the line.
      node.catch((reason: unknown) => { failure ??= { reason }; });
      return node;
    },
  };
};

/**
 * Load a packed GLB, letting the page draw and answer meanwhile. What the loader itself cannot read is a malformed file, not a crash of
 * the host; that there was no memory left for it is for the caller to tell. Once `signal` aborts, the work ends and its reason is thrown.
 */
export async function loadPackedGlb(glb: ArrayBuffer, signal?: AbortSignal): Promise<Group> {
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
  loader.register(slicedNodes(signal));
  try {
    return (await loader.parseAsync(glb, '')).scene;
  } catch (error) {
    signal?.throwIfAborted();
    throw error instanceof ModelRefused || isOutOfMemory(error) ? error : new ModelRefused('malformed', {}, { cause: error });
  }
}
