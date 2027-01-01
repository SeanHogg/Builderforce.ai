/**
 * Reading numbers out of a glTF document: its lists, its buffers (inside the file only) and its accessors. Shared by the preview
 * reader, the import checks and the twin reader, so an accessor is decoded one way. Nothing here trusts the document: an index or a
 * range that does not fit reads as null.
 */

import { MODEL_LIMITS } from '../modelLimits';
import { dataUriBytes } from './glbContainer';
import { finish, STEP_ITEMS, type Steps } from './steps';

export type GltfObject = Record<string, unknown>;

export const isObject = (value: unknown): value is GltfObject => !!value && typeof value === 'object' && !Array.isArray(value);

/** One of the document's top-level lists. An entry that is not an object reads as an empty one, so indices keep their meaning. */
export function gltfList(document: GltfObject, key: string): GltfObject[] {
  const list = document[key];
  return Array.isArray(list) ? list.map((entry: unknown) => (isObject(entry) ? entry : {})) : [];
}

/** The entry an index names, or undefined for anything that is not a valid index into the list. */
export function gltfEntry(list: readonly GltfObject[], index: unknown): GltfObject | undefined {
  return typeof index === 'number' && Number.isInteger(index) ? list[index] : undefined;
}

/** An array of finite numbers of the given length, or the fallback. */
export function numbers(value: unknown, length: number, fallback: readonly number[]): readonly number[] {
  return Array.isArray(value) && value.length === length && value.every((n) => typeof n === 'number' && Number.isFinite(n)) ? value as number[] : fallback;
}

/** Every buffer's bytes: the GLB's own chunk, or what a `data:` URI carries. A buffer that lives anywhere else is null. */
export function gltfBuffers(document: GltfObject, bin: Uint8Array | null): (Uint8Array | null)[] {
  return gltfList(document, 'buffers').map((buffer, index) => {
    if (typeof buffer.uri === 'string' && buffer.uri) return dataUriBytes(buffer.uri)?.bytes ?? null;
    return index === 0 ? bin : null;
  });
}

interface Component {
  bytes: number;
  read: (view: DataView, offset: number) => number;
  /** What a normalized value is divided by. */
  max: number;
}

// Maps, not objects: both are looked up by a value the file chose.
const COMPONENTS: ReadonlyMap<unknown, Component> = new Map([
  [5120, { bytes: 1, read: (view: DataView, offset: number) => view.getInt8(offset), max: 127 }],
  [5121, { bytes: 1, read: (view: DataView, offset: number) => view.getUint8(offset), max: 255 }],
  [5122, { bytes: 2, read: (view: DataView, offset: number) => view.getInt16(offset, true), max: 32_767 }],
  [5123, { bytes: 2, read: (view: DataView, offset: number) => view.getUint16(offset, true), max: 65_535 }],
  [5125, { bytes: 4, read: (view: DataView, offset: number) => view.getUint32(offset, true), max: 4_294_967_295 }],
  [5126, { bytes: 4, read: (view: DataView, offset: number) => view.getFloat32(offset, true), max: 1 }],
]);
const WIDTHS: ReadonlyMap<unknown, number> = new Map([['SCALAR', 1], ['VEC2', 2], ['VEC3', 3], ['VEC4', 4], ['MAT2', 4], ['MAT3', 9], ['MAT4', 16]]);

/** A document with its lists and buffers looked up once. */
export interface GltfSource {
  document: GltfObject;
  buffers: readonly (Uint8Array | null)[];
  bufferViews: readonly GltfObject[];
  accessors: readonly GltfObject[];
}

export function gltfSource(document: GltfObject, bin: Uint8Array | null): GltfSource {
  return { document, buffers: gltfBuffers(document, bin), bufferViews: gltfList(document, 'bufferViews'), accessors: gltfList(document, 'accessors') };
}

const whole = (value: unknown, fallback = 0): number | null =>
  value === undefined ? fallback : typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

/** The bytes of a buffer view, or null when it does not lie inside its buffer. */
export function bufferViewBytes(source: GltfSource, index: unknown): Uint8Array | null {
  const view = gltfEntry(source.bufferViews, index);
  const buffer = typeof view?.buffer === 'number' ? source.buffers[view.buffer] : null;
  const start = whole(view?.byteOffset);
  const length = whole(view?.byteLength, -1);
  if (!view || !buffer || start === null || length === null || length < 0 || start + length > buffer.byteLength) return null;
  return buffer.subarray(start, start + length);
}

/** How many numbers an accessor asks for, or null when its count is not a whole number of elements. An unknown type counts as the widest. */
export function accessorNumbers(accessor: GltfObject | undefined): number | null {
  const count = whole(accessor?.count, -1);
  return count === null || count < 0 ? null : count * (WIDTHS.get(accessor?.type) ?? 16);
}

type Put = (element: number, part: number, value: number) => void;

/** A reader of `count` elements of a buffer view, or null when they do not lie inside it. Checked before anything is allocated. */
function elementsOf(
  source: GltfSource, at: { bufferView: unknown; byteOffset: unknown; component: Component; width: number; count: number },
): ((put: Put) => Steps<void>) | null {
  const bytes = bufferViewBytes(source, at.bufferView);
  const start = whole(at.byteOffset);
  const stride = whole(gltfEntry(source.bufferViews, at.bufferView)?.byteStride);
  const size = at.component.bytes * at.width;
  if (!bytes || start === null || stride === null) return null;
  const step = stride || size;
  if (at.count > 0 && start + (at.count - 1) * step + size > bytes.byteLength) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return function* (put) {
    for (let element = 0; element < at.count; element += 1) {
      for (let part = 0; part < at.width; part += 1) put(element, part, at.component.read(view, start + element * step + part * at.component.bytes));
      if (element % STEP_ITEMS === STEP_ITEMS - 1) yield;
    }
  };
}

export interface GltfNumbers<T> {
  values: T;
  /** Numbers per element. */
  width: number;
  count: number;
}

/** An accessor's numbers as floats, normalized and sparse ones resolved, or null when it cannot be read. */
export const floatsSteps = (source: GltfSource, index: unknown): Steps<GltfNumbers<Float32Array> | null> =>
  readAccessor(source, index, (length) => new Float32Array(length));

/** An accessor's numbers as whole numbers (indices), or null when it cannot be read. */
export const wholesSteps = (source: GltfSource, index: unknown): Steps<GltfNumbers<Uint32Array> | null> =>
  readAccessor(source, index, (length) => new Uint32Array(length));

/** Both, read at once. */
export const readFloats = (source: GltfSource, index: unknown): GltfNumbers<Float32Array> | null => finish(floatsSteps(source, index));
export const readWholes = (source: GltfSource, index: unknown): GltfNumbers<Uint32Array> | null => finish(wholesSteps(source, index));

function* readAccessor<T extends Float32Array | Uint32Array>(source: GltfSource, index: unknown, allocate: (length: number) => T): Steps<GltfNumbers<T> | null> {
  const accessor = gltfEntry(source.accessors, index);
  const component = COMPONENTS.get(accessor?.componentType);
  const width = WIDTHS.get(accessor?.type);
  const count = whole(accessor?.count, -1);
  if (!accessor || !component || !width || count === null || count < 0) return null;
  const sparse = isObject(accessor.sparse) ? accessor.sparse : null;
  // Judged before allocating: no list is longer than one may be, and only a sparse one may lack bytes of its own.
  if (count > MODEL_LIMITS.points) return null;
  const elements = elementsOf(source, { bufferView: accessor.bufferView, byteOffset: accessor.byteOffset, component, width, count });
  if (!elements && (accessor.bufferView !== undefined || !sparse)) return null;

  const values = allocate(count * width);
  const scaled = accessor.normalized === true ? (value: number): number => Math.max(-1, value / component.max) : (value: number): number => value;
  if (elements) yield* elements((element, part, value) => { values[element * width + part] = scaled(value); });
  return sparse && !(yield* applySparse(source, sparse, { component, width, count, values, scaled })) ? null : { values, width, count };
}

/** What a sparse accessor's changes are written over. */
interface SparseTarget {
  component: Component;
  width: number;
  count: number;
  values: Float32Array | Uint32Array;
  scaled(value: number): number;
}

function* applySparse(source: GltfSource, sparse: GltfObject, { values, scaled, ...shape }: SparseTarget): Steps<boolean> {
  const count = whole(sparse.count);
  const indices = isObject(sparse.indices) ? sparse.indices : null;
  const replaced = isObject(sparse.values) ? sparse.values : null;
  const indexComponent = COMPONENTS.get(indices?.componentType);
  if (count === null || count > shape.count || !indices || !replaced || !indexComponent) return false;
  const places = elementsOf(source, { bufferView: indices.bufferView, byteOffset: indices.byteOffset, component: indexComponent, width: 1, count });
  const changes = elementsOf(source, { bufferView: replaced.bufferView, byteOffset: replaced.byteOffset, component: shape.component, width: shape.width, count });
  if (!places || !changes) return false;
  const at = new Uint32Array(count);
  yield* places((element, _part, value) => { at[element] = value; });
  if (at.some((element) => element >= shape.count)) return false;
  yield* changes((element, part, value) => { values[at[element]! * shape.width + part] = scaled(value); });
  return true;
}

// ─── Primitives ──────────────────────────────────────────────────────────────

export const TRIANGLES = 4;
const TRIANGLE_STRIP = 5;
const TRIANGLE_FAN = 6;

/** How many triangles a primitive of this mode draws from `corners` vertices; points and lines draw none. */
export function triangleCountOf(mode: unknown, corners: number): number {
  if (mode === undefined || mode === TRIANGLES) return Math.floor(corners / 3);
  return mode === TRIANGLE_STRIP || mode === TRIANGLE_FAN ? Math.max(0, corners - 2) : 0;
}

export const primitivesOf = (mesh: GltfObject | undefined): GltfObject[] => (Array.isArray(mesh?.primitives) ? (mesh.primitives as unknown[]).filter(isObject) : []);

/** The corners a primitive walks, as its accessors declare them. */
export function cornersOf(source: GltfSource, primitive: GltfObject): number {
  const attributes = isObject(primitive.attributes) ? primitive.attributes : {};
  const accessor = gltfEntry(source.accessors, primitive.indices ?? attributes.POSITION);
  return Number(accessor?.count) || 0;
}

/** The primitives of a mesh that draw a triangle: the only ones that count as parts, are read for an export or show in a preview. */
export const drawnPrimitives = (source: GltfSource, mesh: GltfObject | undefined): GltfObject[] =>
  primitivesOf(mesh).filter((primitive) => triangleCountOf(primitive.mode, cornersOf(source, primitive)) > 0);

/** A strip's or fan's corners as plain triangles, wound alike. `corner` maps a position in the walk to a vertex. */
export function* cornersSteps(mode: unknown, corners: number, corner: (at: number) => number): Steps<Uint32Array> {
  const count = triangleCountOf(mode, corners);
  const out = new Uint32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const [a, b, c] = mode === TRIANGLE_STRIP ? (i % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2]) : mode === TRIANGLE_FAN ? [i + 1, i + 2, 0] : [i * 3, i * 3 + 1, i * 3 + 2];
    out.set([corner(a!), corner(b!), corner(c!)], i * 3);
    if (i % STEP_ITEMS === STEP_ITEMS - 1) yield;
  }
  return out;
}

/** The same at once. */
export const triangleCorners = (mode: unknown, corners: number, corner: (at: number) => number): Uint32Array => finish(cornersSteps(mode, corners, corner));
