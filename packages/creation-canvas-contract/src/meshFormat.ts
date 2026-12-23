/**
 * Which mesh reader a file name, URL, MIME type or format label asks for — shared by the web's model preview and import, and by
 * the ONE Room designer (`@builderforce/knowledge-graph-view`), so an uploaded model is recognised the same way in the web canvas
 * and in the VS Code World. Pure: no parsing, only the name.
 */

import type { RoomModelFormat } from './roomDesign.js';

/** The mesh formats the readers know: ONE type with the set an uploaded room piece may be (`ROOM_MODEL_FORMATS`). */
export type MeshFormat = RoomModelFormat;

const MESH_EXTENSIONS: ReadonlyArray<readonly [string, MeshFormat]> = [
  ['stl', 'stl'], ['obj', 'obj'], ['gltf', 'gltf'], ['glb', 'glb'], ['step', 'step'], ['stp', 'step'],
];

/**
 * Which reader a FILE NAME asks for: its final extension only, so `evil.stl.html` is not a mesh and `chair.glb` is. Use this for a
 * file a person picked or dropped; `meshFormatFromHint` is for URLs, MIME types and format labels.
 */
export function meshFormatFromFileName(name: string): MeshFormat | null {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return null;
  const extension = name.slice(dot + 1).toLowerCase();
  return MESH_EXTENSIONS.find(([token]) => token === extension)?.[1] ?? null;
}

/**
 * Which reader a URL, MIME type or format label asks for (a file name: `meshFormatFromFileName`).
 *
 * Only the head of the value is inspected: a `data:` URL carries its media type
 * at the front and its payload — which may contain any of these words — after it.
 */
export function meshFormatFromHint(hint: string): MeshFormat | null {
  const value = hint.slice(0, 200).toLowerCase();
  for (const [token, format] of MESH_EXTENSIONS) {
    if (new RegExp(`(^|[^a-z0-9])${token}([^a-z0-9]|$)`).test(value)) return format;
  }
  return null;
}
