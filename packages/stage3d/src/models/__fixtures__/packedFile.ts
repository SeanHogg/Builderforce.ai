/** What the loader is given for a model file, for a test to look into. */

import { readGlb } from '../mesh/glbContainer';
import { gltfSource, type GltfObject, type GltfSource } from '../mesh/gltfDocument';
import { gltfJson } from '../mesh/gltfTriangles';
import { finish, type Steps } from '../mesh/steps';
import type { OpenAs } from '../openModel';
import { packedGlb } from '../packedGlb';
import { openModel } from './atOnce';

/** The packing of a file, before it is done. */
export function packing(data: ArrayBuffer, as?: OpenAs): Steps<ArrayBuffer> {
  const { content } = openModel({ data }, as);
  if (content.kind !== 'gltf') throw new Error('not a glTF');
  return packedGlb(content.source, content.roots);
}

/** The packed file, to read its lists from. */
export function packedSource(data: ArrayBuffer, as?: OpenAs): GltfSource {
  const { json, bin } = readGlb(finish(packing(data, as)))!;
  return gltfSource(gltfJson(json)!, bin);
}

/** The packed document. */
export const packedDocument = (data: ArrayBuffer, as?: OpenAs): GltfObject => packedSource(data, as).document;
