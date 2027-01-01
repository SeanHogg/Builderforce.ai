/** WHICH MESH FORMAT A FILE IS IN, and the reader of each format that is only triangles. */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { GLB_MAGIC } from './glbContainer';
import type { Steps } from './steps';
import { isBinaryStl, readAsciiStl, readBinaryStl, readObj, readStep, type TriangleSink } from './triangles';

export const decodeText = (data: ArrayBuffer): string => new TextDecoder().decode(data);

/** What the bytes look like, when nothing named the format. */
export function sniffMeshFormat(data: ArrayBuffer): MeshFormat | null {
  if (data.byteLength >= 4 && new DataView(data).getUint32(0, true) === GLB_MAGIC) return 'glb';
  const head = decodeText(data.slice(0, 1024)).trimStart();
  if (/^ISO-10303/i.test(head)) return 'step';
  if (head.startsWith('{')) return 'gltf';
  if (/^solid\b/i.test(head) || /facet\s+normal/i.test(head)) return 'stl';
  if (/^(#|v\s|o\s|mtllib\b|usemtl\b)/m.test(head)) return 'obj';
  return data.byteLength >= 84 ? 'stl' : null;
}

/** The formats that are only triangles, each read in steps into what the caller keeps them in. `text`: the file, if it is decoded already. */
export const TRIANGLE_READERS: Readonly<Record<Exclude<MeshFormat, 'glb' | 'gltf'>, (data: ArrayBuffer, sink: TriangleSink, text?: string) => Steps<void>>> = {
  obj: (data, sink, text = decodeText(data)) => readObj(text, sink),
  step: (data, sink, text = decodeText(data)) => readStep(text, sink),
  stl: (data, sink, text) => (text === undefined && isBinaryStl(data) ? readBinaryStl(data, sink) : readAsciiStl(text ?? decodeText(data), sink)),
};
