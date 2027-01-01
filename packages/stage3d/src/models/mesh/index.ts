/**
 * `@builderforce/stage3d/models/mesh` — reading a mesh as plain triangles, whatever container it arrived in. Pure: no three, no
 * renderer and no request of its own, so a card's preview, the server and a test read it alike. A model that is to STAND in the World goes
 * through the import engine instead (`@builderforce/stage3d/models`), which keeps its materials, names and structure.
 */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { GLB_MAGIC } from './glbContainer';
import { parseGlb, parseGltf } from './gltfTriangles';
import { zUpTriangles } from './meshFrame';
import type { Steps } from './steps';
import {
  isBinaryStl, listed, readAsciiStl, readBinaryStl, readObj, readStep, type GeometryTriangle, type TriangleSink,
} from './triangles';

export { modelFileBytes } from './modelFileBytes';
export { parseGlb, parseGltf } from './gltfTriangles';
export { parseAsciiStl, parseBinaryStl, parseObj, parseStepTriangles, type GeometryTriangle } from './triangles';

const decodeText = (data: ArrayBuffer): string => new TextDecoder().decode(data);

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

/** One reader per format. */
const READERS: Readonly<Record<MeshFormat, (data: ArrayBuffer) => GeometryTriangle[]>> = {
  glb: parseGlb,
  gltf: (data) => parseGltf(decodeText(data)),
  obj: (data) => listed((sink) => TRIANGLE_READERS.obj(data, sink)),
  step: (data) => listed((sink) => TRIANGLE_READERS.step(data, sink)),
  stl: (data) => listed((sink) => TRIANGLE_READERS.stl(data, sink)),
};

/**
 * Read a mesh from whatever container it arrived in, as the file writes its coordinates.
 *
 * `format` is the caller's hint (from a file name or media type); when it is absent the bytes are sniffed instead.
 */
export function parseMeshTriangles(data: ArrayBuffer, format?: MeshFormat | null): GeometryTriangle[] {
  const resolved = format ?? sniffMeshFormat(data);
  return resolved ? READERS[resolved](data) : [];
}

/** A mesh for the flat preview (`meshPreviewSvg`): read, and turned upright whatever its format calls up. */
export function parsePreviewTriangles(data: ArrayBuffer, format?: MeshFormat | null): GeometryTriangle[] {
  const resolved = format ?? sniffMeshFormat(data);
  return resolved ? zUpTriangles(READERS[resolved](data), resolved) : [];
}
