/**
 * The mesh formats that are only triangles: STL (text and binary), OBJ and the tessellation a STEP file carries. Each reader
 * hands over the coordinates as the file writes them; which way is up and how long a unit is, is `meshFrame.ts`'s to say. It reads in
 * steps (`steps.ts`) into whatever the caller keeps triangles in; the `parse…` forms read at once into a list.
 */

import { MODEL_LIMITS } from '../modelLimits';
import { eachLine, finish, STEP_ITEMS, type Steps } from './steps';

export interface GeometryTriangle {
  vertices: [number, number, number][];
}

/** Where a reader puts what it finds. Either may throw to end the reading. */
export interface TriangleSink {
  /** The three corners of a triangle, one after the other. */
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): void;
  /** How many points the file has listed so far, for a format that lists them before its triangles. */
  points?(count: number): void;
}

/** What a reader finds, read at once into a list. */
export function listed(read: (sink: TriangleSink) => Steps<void>): GeometryTriangle[] {
  const triangles: GeometryTriangle[] = [];
  finish(read({
    add: (ax, ay, az, bx, by, bz, cx, cy, cz) => { triangles.push({ vertices: [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] }); },
  }));
  return triangles;
}

/** The triangle three places in a flat list of points name. */
function addCorners(sink: TriangleSink, points: readonly number[], a: number, b: number, c: number): void {
  const [i, j, k] = [a * 3, b * 3, c * 3];
  sink.add(points[i]!, points[i + 1]!, points[i + 2]!, points[j]!, points[j + 1]!, points[j + 2]!, points[k]!, points[k + 1]!, points[k + 2]!);
}

/* ---------- STL ---------- */

/** Read the facets of an ASCII STL — the form Canvas itself writes. */
export function readAsciiStl(source: string, sink: TriangleSink): Steps<void> {
  let corners: number[] = [];
  return eachLine(source, (start, end) => {
    const line = source.slice(start, end);
    const match = /^\s*vertex\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)/.exec(line);
    if (!match) {
      if (/^\s*endfacet/.test(line)) corners = [];
      return;
    }
    const vertex = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!vertex.every(Number.isFinite)) return;
    corners.push(...vertex);
    if (corners.length < 9) return;
    addCorners(sink, corners, 0, 1, 2);
    corners = [];
  });
}

export const parseAsciiStl = (source: string): GeometryTriangle[] => listed((sink) => readAsciiStl(source, sink));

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

export function* readBinaryStl(data: ArrayBuffer, sink: TriangleSink): Steps<void> {
  const count = binaryStlCount(data);
  const view = new DataView(data);
  const corners = new Array<number>(9).fill(0);
  for (let index = 0; index < count; index += 1) {
    // 50 bytes per facet: a normal we recompute anyway, then three vertices.
    const base = STL_HEADER_BYTES + index * STL_FACET_BYTES + 12;
    for (let at = 0; at < 9; at += 1) corners[at] = view.getFloat32(base + at * 4, true);
    if (corners.every(Number.isFinite)) addCorners(sink, corners, 0, 1, 2);
    if (index % STEP_ITEMS === STEP_ITEMS - 1) yield;
  }
}

export const parseBinaryStl = (data: ArrayBuffer): GeometryTriangle[] => listed((sink) => readBinaryStl(data, sink));

/* ---------- OBJ ---------- */

const isBlank = (source: string, at: number): boolean => {
  const code = source.charCodeAt(at);
  return code === 32 || (code >= 9 && code <= 13) || (code >= 160 && /\s/.test(source[at]!));
};

/** Where a line's first word starts; its end when it has none. */
function firstWord(source: string, start: number, end: number): number {
  let at = start;
  while (at < end && isBlank(source, at)) at += 1;
  return at;
}

/** One face, its words from `start`: fanned into triangles as they are read, as a single face may be the whole file. */
function* readObjFace(source: string, start: number, end: number, points: readonly number[], sink: TriangleSink): Steps<void> {
  const count = points.length / 3;
  const words = /\S+/g;
  words.lastIndex = start;
  let read = 0;
  let first = -1;
  let last = -1;
  for (let word = words.exec(source); word && word.index < end; word = words.exec(source)) {
    // `f v`, `f v/vt`, `f v//vn` and `f v/vt/vn` all lead with the vertex index,
    // and a negative index counts back from the vertices seen so far.
    const raw = Number(word[0].split('/', 1)[0]);
    const index = raw < 0 ? count + raw : raw - 1;
    read += 1;
    if (read % STEP_ITEMS === 0) yield;
    if (!Number.isInteger(index) || index < 0 || index >= count) continue;
    if (first < 0) first = index;
    else {
      if (last >= 0) addCorners(sink, points, first, last, index);
      last = index;
    }
  }
}

/** Read an OBJ's vertices and faces. Faces of any size are fanned into triangles. */
export function readObj(source: string, sink: TriangleSink): Steps<void> {
  const points: number[] = [];
  return eachLine(source, (start, end) => {
    const at = firstWord(source, start, end);
    if (source.startsWith('f ', at)) return readObjFace(source, at + 2, end, points, sink);
    if (source.startsWith('v ', at)) {
      const parts = source.slice(at + 2, end).trim().split(/\s+/, 3).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) points.push(...parts);
    }
    return undefined;
  });
}

export const parseObj = (source: string): GeometryTriangle[] => listed((sink) => readObj(source, sink));

/* ---------- STEP ---------- */

/** Where the entry whose list opens before `start` closes: its `)` and the place after its `;`. Null when nothing closes it. */
function entryEnd(source: string, start: number): { close: number; next: number } | null {
  for (let semicolon = source.indexOf(';', start); semicolon >= 0; semicolon = source.indexOf(';', semicolon + 1)) {
    let close = semicolon - 1;
    while (close > start && isBlank(source, close)) close -= 1;
    if (close >= start && source[close] === ')') return { close, next: semicolon + 1 };
  }
  return null;
}

/** The number of the entry whose keyword starts at `at` (`#12 = KEYWORD`), or null when it is not numbered. */
function entryId(source: string, at: number): string | null {
  const blanksBefore = (end: number): number => {
    let start = end;
    while (start > 0 && isBlank(source, start - 1)) start -= 1;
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
 * Nothing in the file says how many points or triangles follow, so reading stops at the first triangle over `limit`, and with no
 * triangles at the first point over `MODEL_LIMITS.points`.
 */
export function* readStep(source: string, sink: TriangleSink, limit: number = MODEL_LIMITS.triangles): Steps<void> {
  const coordinateLists = new Map<string, number[]>();
  let listedPoints = 0;
  for (const { id, body } of stepEntries(source, /COORDINATES_LIST\s*\(/, true)) {
    const points: number[] = [];
    for (const triple of body.matchAll(/\(\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*\)/g)) {
      const point = [Number(triple[1]), Number(triple[2]), Number(triple[3])];
      if (!point.every(Number.isFinite)) continue;
      points.push(...point);
      listedPoints += 1;
      if (listedPoints > MODEL_LIMITS.points) {
        sink.points?.(listedPoints);
        return;
      }
      if (listedPoints % STEP_ITEMS === 0) yield;
    }
    if (points.length) coordinateLists.set(id!, points);
  }
  if (!coordinateLists.size) return;

  let triangles = 0;
  let read = 0;
  for (const { body } of stepEntries(source, /TRIANGULATED_FACE_SET\s*\(/, false)) {
    const reference = /#(\d+)/.exec(body)?.[1];
    const points = reference ? coordinateLists.get(reference) : coordinateLists.values().next().value;
    if (!points) continue;
    // The face set's last list of integer triples is its triangle table; the
    // lists before it are normals and per-point indices, which a shaded preview
    // recomputes for itself.
    for (const group of body.matchAll(/\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g)) {
      read += 1;
      if (read % STEP_ITEMS === 0) yield;
      const [a, b, c] = [Number(group[1]) - 1, Number(group[2]) - 1, Number(group[3]) - 1];
      if (Math.min(a, b, c) < 0 || Math.max(a, b, c) >= points.length / 3) continue;
      addCorners(sink, points, a, b, c);
      triangles += 1;
      if (triangles > limit) return;
    }
  }
}

export const parseStepTriangles = (source: string, limit?: number): GeometryTriangle[] => listed((sink) => readStep(source, sink, limit));

/* ---------- counting before reading ---------- */

/** What the lines that start with `word` (leading blanks allowed) weigh together, without building a list of lines. */
function countLines(source: string, word: string, weigh: (start: number, end: number) => number): number {
  let count = 0;
  // One walk over the lines: each is asked once what it starts with, however often the word comes back later in it.
  finish(eachLine(source, (start, end) => {
    const at = firstWord(source, start, end);
    if (source.startsWith(word, at)) count += weigh(at + word.length, end);
  }));
  return count;
}

/** About how many triangles a text STL holds, cheap enough to ask before reading it. */
export const countAsciiStl = (source: string): number => countLines(source, 'endfacet', () => 1);

function countWords(source: string, start: number, end: number): number {
  let count = 0;
  for (let at = firstWord(source, start, end); at < end; at = firstWord(source, at, end)) {
    count += 1;
    while (at < end && !isBlank(source, at)) at += 1;
  }
  return count;
}

/** How many triangles an OBJ's faces fan into. */
export const countObj = (source: string): number => countLines(source, 'f ', (start, end) => Math.max(0, countWords(source, start, end) - 2));
