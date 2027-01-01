/**
 * `@builderforce/stage3d/models/mesh` — reading a mesh as plain triangles, whatever container it arrived in. Pure: no three, no
 * renderer and no request of its own, so a card's preview, the server and a test read it alike. A model that is to STAND in the World goes
 * through the import engine instead (`@builderforce/stage3d/models`), which keeps its materials, names and structure.
 *
 * A file somebody else made is read with `readMeshPreview`, in a worker. The `parse…` forms read at once, for what the host wrote itself.
 */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { readInWorker } from '../reader/readInWorker';
import { sniffMeshFormat } from './formats';
import { meshPreviewSteps, trianglesIn, type MeshPreview } from './meshPreview';
import { listed, type GeometryTriangle } from './triangles';

export { setModelReaderWorker } from '../reader/readerWorkers';
export { sniffMeshFormat, TRIANGLE_READERS } from './formats';
export { parseGlb, parseGltf } from './gltfTriangles';
export { modelFileBytes } from './modelFileBytes';
export { parseAsciiStl, parseBinaryStl, parseObj, parseStepTriangles, type GeometryTriangle } from './triangles';

/**
 * Read a mesh from whatever container it arrived in, as the file writes its coordinates.
 *
 * `format` is the caller's hint (from a file name or media type); when it is absent the bytes are sniffed instead.
 */
export function parseMeshTriangles(data: ArrayBuffer, format?: MeshFormat | null): GeometryTriangle[] {
  const resolved = format ?? sniffMeshFormat(data);
  return resolved ? listed((take) => trianglesIn(data, resolved, take)) : [];
}

/**
 * A mesh for the flat preview (`meshPreviewSvg`), off the page. No triangles: nothing in the file can be drawn. Rejects with a
 * `ModelRefused` for one that takes too long to read.
 */
export const readMeshPreview = (data: ArrayBuffer, format?: MeshFormat | null, signal?: AbortSignal): Promise<MeshPreview> =>
  readInWorker('preview', { data, format }, meshPreviewSteps, signal);
