/**
 * The mesh formats that are only triangles: STL (text and binary), OBJ and the tessellation a STEP file carries. Each reader
 * returns the coordinates as the file writes them; which way is up and how long a unit is, is `meshFrame.ts`'s to say.
 */

import { MODEL_LIMITS } from '../modelLimits';

export interface GeometryTriangle {
  vertices: [number, number, number][];
}

/* ---------- STL ---------- */

/** Read the facets of an ASCII STL — the form Canvas itself writes. */
export function parseAsciiStl(source: string): GeometryTriangle[] {
  const triangles: GeometryTriangle[] = [];
  let vertices: [number, number, number][] = [];
  for (const line of source.split(/\r?\n/)) {
    const match = /^\s*vertex\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)/.exec(line);
    if (!match) {
      if (/^\s*endfacet/.test(line)) vertices = [];
      continue;
    }
    const vertex: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (vertex.some((component) => !Number.isFinite(component))) continue;
    vertices.push(vertex);
    if (vertices.length === 3) {
      triangles.push({ vertices: [vertices[0]!, vertices[1]!, vertices[2]!] });
      vertices = [];
    }
  }
  return triangles;
}

const STL_HEADER_BYTES = 84;
const STL_FACET_BYTES = 50;

/**
 * ASCII and binary STL share an extension, so the bytes decide.
 *
 * A binary file's triangle count exactly accounts for its length, which is the
 * reliable test; the text sniff is the fallback for a file whose count field is
 * wrong, where an ASCII header is the only remaining evidence.
 */
export function isBinaryStl(data: ArrayBuffer): boolean {
  if (data.byteLength < STL_HEADER_BYTES) return false;
  if (STL_HEADER_BYTES + new DataView(data).getUint32(80, true) * STL_FACET_BYTES === data.byteLength) return true;
  const head = new TextDecoder().decode(data.slice(0, 512));
  return !/^\s*solid/i.test(head) || !/facet\s+normal/i.test(head);
}

/** How many facets a binary STL really holds: what it declares, or what its length allows when that is less. */
export function binaryStlCount(data: ArrayBuffer): number {
  if (data.byteLength < STL_HEADER_BYTES) return 0;
  return Math.min(new DataView(data).getUint32(80, true), Math.floor((data.byteLength - STL_HEADER_BYTES) / STL_FACET_BYTES));
}

export function parseBinaryStl(data: ArrayBuffer): GeometryTriangle[] {
  const count = binaryStlCount(data);
  const view = new DataView(data);
  const triangles: GeometryTriangle[] = [];
  for (let index = 0; index < count; index += 1) {
    // 50 bytes per facet: a normal we recompute anyway, then three vertices.
    const base = STL_HEADER_BYTES + index * STL_FACET_BYTES + 12;
    const vertex = (corner: number): [number, number, number] => [
      view.getFloat32(base + corner * 12, true),
      view.getFloat32(base + corner * 12 + 4, true),
      view.getFloat32(base + corner * 12 + 8, true),
    ];
    const vertices: [number, number, number][] = [vertex(0), vertex(1), vertex(2)];
    if (vertices.every((point) => point.every((component) => Number.isFinite(component)))) {
      triangles.push({ vertices: [vertices[0]!, vertices[1]!, vertices[2]!] });
    }
  }
  return triangles;
}

/* ---------- OBJ ---------- */

/** Read an OBJ's vertices and faces. Faces of any size are fanned into triangles. */
export function parseObj(source: string): GeometryTriangle[] {
  const points: [number, number, number][] = [];
  const triangles: GeometryTriangle[] = [];
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('v ')) {
      const parts = trimmed.slice(2).trim().split(/\s+/).slice(0, 3).map(Number);
      if (parts.length === 3 && parts.every((component) => Number.isFinite(component))) {
        points.push([parts[0]!, parts[1]!, parts[2]!]);
      }
    } else if (trimmed.startsWith('f ')) {
      // `f v`, `f v/vt`, `f v//vn` and `f v/vt/vn` all lead with the vertex index,
      // and a negative index counts back from the vertices seen so far.
      const corners = trimmed.slice(2).trim().split(/\s+/).map((token) => {
        const raw = Number(token.split('/')[0]);
        if (!Number.isFinite(raw) || raw === 0) return -1;
        return raw < 0 ? points.length + raw : raw - 1;
      }).filter((index) => index >= 0 && index < points.length);
      for (let corner = 2; corner < corners.length; corner += 1) {
        triangles.push({ vertices: [points[corners[0]!]!, points[corners[corner - 1]!]!, points[corners[corner]!]!] });
      }
    }
  }
  return triangles;
}

/* ---------- STEP ---------- */

/** Where the entry whose list opens before `start` closes: its `)` and the place after its `;`. Null when nothing closes it. */
function entryEnd(source: string, start: number): { close: number; next: number } | null {
  for (let semicolon = source.indexOf(';', start); semicolon >= 0; semicolon = source.indexOf(';', semicolon + 1)) {
    let close = semicolon - 1;
    while (close > start && /\s/.test(source[close]!)) close -= 1;
    if (close >= start && source[close] === ')') return { close, next: semicolon + 1 };
  }
  return null;
}

/** The number of the entry whose keyword starts at `at` (`#12 = KEYWORD`), or null when it is not numbered. */
function entryId(source: string, at: number): string | null {
  const blanksBefore = (end: number): number => {
    let start = end;
    while (start > 0 && /\s/.test(source[start - 1]!)) start -= 1;
    return start;
  };
  const equals = blanksBefore(at) - 1;
  if (source[equals] !== '=') return null;
  const end = blanksBefore(equals);
  let start = end;
  while (start > 0 && /\d/.test(source[start - 1]!)) start -= 1;
  return start < end && source[start - 1] === '#' ? source.slice(start, end) : null;
}

/** The entries a keyword opens, in one walk over the text: it goes on after each entry, and ends at the first that never closes. */
function* stepEntries(source: string, keyword: RegExp, numbered: boolean): Generator<{ id: string | null; body: string }> {
  const opening = new RegExp(keyword, 'gi');
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    const id = numbered ? entryId(source, match.index) : null;
    if (numbered && id === null) continue;
    const end = entryEnd(source, opening.lastIndex);
    if (!end) return;
    yield { id, body: source.slice(opening.lastIndex, end.close) };
    opening.lastIndex = end.next;
  }
}

/**
 * Read the tessellated face sets an AP242 STEP file carries.
 *
 * A STEP part is normally analytic B-rep — surfaces defined by equations, which
 * need a geometry kernel to turn into triangles. Where the file also ships a
 * tessellation (which exporters targeting viewers routinely include) those
 * triangles are exactly what a preview wants, so they are read directly. A file
 * with no tessellation returns nothing rather than a guessed shape.
 *
 * Nothing in the file says how many triangles follow, so reading stops at the first one over `limit`.
 */
export function parseStepTriangles(source: string, limit: number = MODEL_LIMITS.triangles): GeometryTriangle[] {
  const coordinateLists = new Map<string, [number, number, number][]>();
  for (const { id, body } of stepEntries(source, /COORDINATES_LIST\s*\(/, true)) {
    const points: [number, number, number][] = [];
    for (const triple of body.matchAll(/\(\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*\)/g)) {
      const point: [number, number, number] = [Number(triple[1]), Number(triple[2]), Number(triple[3])];
      if (point.every((component) => Number.isFinite(component))) points.push(point);
    }
    if (points.length) coordinateLists.set(id!, points);
  }
  if (!coordinateLists.size) return [];

  const triangles: GeometryTriangle[] = [];
  for (const { body } of stepEntries(source, /TRIANGULATED_FACE_SET\s*\(/, false)) {
    const reference = /#(\d+)/.exec(body)?.[1];
    const points = reference ? coordinateLists.get(reference) : coordinateLists.values().next().value;
    if (!points) continue;
    // The face set's last list of integer triples is its triangle table; the
    // lists before it are normals and per-point indices, which a shaded preview
    // recomputes for itself.
    for (const group of body.matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g)) {
      const corners = [Number(group[1]) - 1, Number(group[2]) - 1, Number(group[3]) - 1];
      if (corners.some((index) => index < 0 || index >= points.length)) continue;
      triangles.push({ vertices: [points[corners[0]!]!, points[corners[1]!]!, points[corners[2]!]!] });
      if (triangles.length > limit) return triangles;
    }
  }
  return triangles;
}

/* ---------- counting before reading ---------- */

/** How often a line of the text starts with `word` (leading blanks allowed), without building a list of lines. */
function countLines(source: string, word: string, weigh: (line: string) => number = () => 1): number {
  let count = 0;
  // One walk over the lines: each is asked once what it starts with, however often the word comes back later in it.
  for (let start = 0; start < source.length;) {
    const newline = source.indexOf('\n', start);
    const end = newline < 0 ? source.length : newline;
    let at = start;
    while (at < end && /\s/.test(source[at]!)) at += 1;
    if (source.startsWith(word, at)) count += weigh(source.slice(at, end));
    start = end + 1;
  }
  return count;
}

/** About how many triangles a text STL holds, cheap enough to ask before reading it. */
export const countAsciiStl = (source: string): number => countLines(source, 'endfacet');

/** How many triangles an OBJ's faces fan into. */
export const countObj = (source: string): number => countLines(source, 'f ', (line) => Math.max(0, line.trim().split(/\s+/).length - 3));
