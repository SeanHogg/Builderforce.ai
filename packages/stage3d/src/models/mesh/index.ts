/**
 * `@builderforce/stage3d/models/mesh` — reading a mesh as plain triangles, whatever container it arrived in. Pure: no three, no
 * renderer and no network, so a card's preview, the server and a test read it alike. A model that is to STAND in the World goes
 * through the import engine instead (`@builderforce/stage3d/models`), which keeps its materials, names and structure.
 */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { GLB_MAGIC } from './glbContainer';
import { parseGlb, parseGltf } from './gltfTriangles';
import { zUpTriangles } from './meshFrame';
import { isBinaryStl, parseAsciiStl, parseBinaryStl, parseObj, parseStepTriangles, type GeometryTriangle } from './triangles';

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

/** One reader per format. */
const READERS: Readonly<Record<MeshFormat, (data: ArrayBuffer) => GeometryTriangle[]>> = {
  glb: parseGlb,
  gltf: (data) => parseGltf(decodeText(data)),
  obj: (data) => parseObj(decodeText(data)),
  step: (data) => parseStepTriangles(decodeText(data)),
  stl: (data) => (isBinaryStl(data) ? parseBinaryStl(data) : parseAsciiStl(decodeText(data))),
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
