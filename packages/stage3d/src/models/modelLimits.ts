/**
 * WHAT A MODEL FILE MAY BE, and the answer when it is not: a typed reason with the number that broke it, never a sentence. The host
 * words each code in the reader's language. No three: a host can judge a refusal without loading the engine.
 */

import { ASSET_MAX_MODEL_BYTES } from '@builderforce/asset-limits';

export const MODEL_LIMITS = {
  bytes: ASSET_MAX_MODEL_BYTES,
  triangles: 1_000_000,
  /** Entries in one list, or points a STEP file lists: three for every triangle a model may have. */
  points: 3_000_000,
  /** Parts of one model, without the containers that only stand around all of it. */
  nodes: 5_000,
  /**
   * Nodes of a whole file written here, which holds many models. The largest office is 2,865 without uploads: the ground, 64 levels
   * (`MAX_ROOM_LEVELS`) and 400 pieces (`MAX_FURNITURE`) of 7 nodes at most. Four models of 5,000 parts with their 3 containers each
   * add 20,012. What is left is for the World around the office.
   */
  fileNodes: 25_000,
  /** Nodes inside one another, in a new model. Each level is a call on the stack wherever three walks the tree. */
  depth: 500,
  /** The same in a file written here: a stored model may be as deep as it has parts, and stands in up to 8 pieces with containers around. */
  fileDepth: 5_100,
  /** Joints a new model has moved for every frame: a skeleton's, again for each shape on it. At this many they take about 3 ms of it. */
  joints: 20_000,
  /** The same in a model that is stored already, from before there was a limit: about 30 ms of each frame. */
  storedJoints: 200_000,
  /** Morph targets on one shape of a new model. The most detailed faces in use have some hundreds. */
  targets: 1_000,
  /** Pictures it lists, the same one again included: as many as it may have parts. */
  images: 5_000,
  /** The same in a file written here, which holds many models. */
  fileImages: 25_000,
  /** Pixels along a texture's longer side. */
  texture: 4_096,
  /**
   * Pixels of all pictures of a new model together: 8 of the largest, or 32 of 2,048. Decoded they take four bytes each, and a third
   * more for the smaller copies a renderer makes: about 0.7 GB, which an ordinary laptop's graphics can hold beside the room.
   */
  pixels: 8 * 4_096 * 4_096,
  /** The same in a model that is stored already, and in a file written here: 32 of the largest, as when they were accepted. */
  filePixels: 32 * 4_096 * 4_096,
  /** Pixels all models one page shows keep in memory. One alone is always shown, whatever it has (`modelCache.ts`). */
  roomPixels: 32 * 4_096 * 4_096,
  /** Vertices it asks to be placed: a part's own, again for each use, instance and morph target. */
  vertices: 50_000_000,
  /** Numbers in all its lists together, as read into memory (four bytes each). Only lists that share bytes or carry none get here. */
  numbers: 128 * 1_024 * 1_024,
  /**
   * Entries of one kind in a glTF document, used or not: nodes, primitives, accessors, names. The largest file written here has 25,000
   * meshes (`fileNodes`) of five lists each, so 125,000 accessors, and with as many pictures 150,000 buffer views.
   */
  listed: 250_000,
  /** Values in the text of a glTF document: how long it takes to parse. The largest file written here has about 5.5 million. */
  values: 6_000_000,
  /** Lists and blocks inside one another in that text. What is read of it is 10 deep; the rest is an author's own notes. */
  nesting: 1_000,
} as const;
export type ModelLimits = Readonly<Record<keyof typeof MODEL_LIMITS, number>>;

export const MODEL_REFUSALS = [
  'too-large', 'too-many-triangles', 'too-many-nodes', 'too-many-pictures', 'texture-too-large', 'too-many-joints', 'too-many-targets', 'too-deep',
  // Too many entries in the file itself, whatever they are and whether anything shows them.
  'too-many-entries',
  // An office holds something with a skeleton or morph targets, which no file written here does. A model by itself may have both.
  'moving-in-office',
  // Within every limit, and still more than can be read in the time a file may take.
  'too-complex',
  // Within every limit, and still more than the memory there is.
  'out-of-memory',
  // Written by a newer version, and too much to be shown as one plain model instead.
  'newer-twin',
  // Allowed by itself, but too much beside the other models of the room.
  'room-pictures-too-large',
  // A file about to be written, not one being read: `subject` names its largest models.
  'too-many-file-parts', 'too-many-file-triangles', 'file-pictures-too-large',
  // The file asks for something outside itself: another file, or an address.
  'external-reference',
  // It cannot be read without an extension this engine does not have (Draco, meshopt, Basis).
  'unsupported-extension', 'unsupported-format', 'unreadable-texture', 'malformed', 'no-geometry',
] as const;
export type ModelRefusal = (typeof MODEL_REFUSALS)[number];

export interface ModelRefusalDetail {
  /** What the file has, and what it may have: bytes, triangles, nodes or pixels. */
  actual?: number;
  limit?: number;
  /** What was refused, by name: an extension, or the largest models of a file to write. */
  subject?: string;
}

/** A model the engine will not open. `code` is for the host to word; `message` is for logs only. */
export class ModelRefused extends Error {
  constructor(readonly code: ModelRefusal, readonly detail: ModelRefusalDetail = {}, options?: ErrorOptions) {
    super(`model refused: ${code}${detail.subject ? ` (${detail.subject})` : ''}${detail.limit === undefined ? '' : ` (${detail.actual} > ${detail.limit})`}`, options);
    this.name = 'ModelRefused';
  }
}

/** Whether a file was refused for having too much of something, not for being broken. */
export const isOverLimit = (error: unknown): error is ModelRefused => error instanceof ModelRefused && error.detail.limit !== undefined;

/** Whether there was no memory left for something, in each browser's words. Other errors of the same class are faults of the file. */
export const isOutOfMemory = (error: unknown): boolean => /allocation|out of memory/i.test(error instanceof Error ? error.message : String(error));

/** The refusal for each limit. `triangle`: how many of the unit make a triangle, for a limit the person is told in triangles. */
const OVER: Readonly<Record<Exclude<keyof ModelLimits, 'pixels' | 'filePixels'>, { code: ModelRefusal; triangle?: number }>> = {
  bytes: { code: 'too-large' }, triangles: { code: 'too-many-triangles' }, nodes: { code: 'too-many-nodes' }, fileNodes: { code: 'too-many-nodes' },
  roomPixels: { code: 'room-pictures-too-large' },
  depth: { code: 'too-deep' }, fileDepth: { code: 'too-deep' }, joints: { code: 'too-many-joints' }, storedJoints: { code: 'too-many-joints' },
  targets: { code: 'too-many-targets' }, listed: { code: 'too-many-entries' }, values: { code: 'too-many-entries' }, nesting: { code: 'malformed' },
  images: { code: 'too-many-pictures' }, fileImages: { code: 'too-many-pictures' }, texture: { code: 'texture-too-large' },
  points: { code: 'too-many-triangles', triangle: 3 }, vertices: { code: 'too-many-triangles', triangle: 3 }, numbers: { code: 'too-many-triangles', triangle: 9 },
};

/** Refuse the file when it has more of `what` than it may. */
export function withinModelLimit(what: keyof typeof OVER, actual: number): void {
  const limit = MODEL_LIMITS[what];
  if (actual <= limit) return;
  const { code, triangle } = OVER[what];
  throw new ModelRefused(code, triangle ? { actual: Math.ceil(actual / triangle), limit: MODEL_LIMITS.triangles } : { actual, limit });
}

/** What may still be read, asked before each list or picture is copied. Models read with the same one share `MODEL_LIMITS.numbers` (`twin/officeLoads.ts` counts them first). */
export function readingBudget(): (numbers: number) => void {
  let total = 0;
  return (numbers) => {
    total += numbers;
    withinModelLimit('numbers', total);
  };
}

/** Pictures together, each as often as it is kept in memory. */
export interface PictureTotals {
  count: number;
  pixels: number;
  /** The longest side of any. */
  longest: number;
}

export interface PictureCount extends PictureTotals {
  /** `times`: in how many ways it is shown, as it is kept in memory again for each. */
  add: (size: { width: number; height: number }, times?: number) => void;
}

/** Adds pictures up, to those counted before when there are any. One that nothing shows is kept once. */
export function pictureTotals({ count, pixels, longest }: PictureTotals = { count: 0, pixels: 0, longest: 0 }): PictureCount {
  const totals: PictureCount = {
    count, pixels, longest,
    add: ({ width, height }, ways = 1) => {
      const times = Math.max(1, ways);
      totals.count += times;
      totals.pixels += width * height * times;
      totals.longest = Math.max(totals.longest, width, height);
    },
  };
  return totals;
}

/** What is counted of a file, one about to be written as well as one being read. */
export interface FileTotals {
  triangles: number;
  vertices: number;
  nodes: number;
  /** Nodes inside one another. */
  depth: number;
  /** Joints moved for every frame. */
  joints: number;
  /** Pictures listed. */
  images: number;
  pictures: PictureTotals;
}

/**
 * Whose limits hold: those of a model that is new, those of one that is stored already, which it was accepted under, or those of a file
 * of ours that holds many. That a model is stored is the caller's word, never the file's.
 */
export type FileKind = 'model' | 'stored' | 'file';

/**
 * Which limit each kind is held to. A stored model is as deep as it has parts at most, so it has no limit of its own for that. An office
 * may have no joints at all (`refuseMoving`); what is asked here of one is what a model may have.
 */
const HELD_TO = {
  model: { nodes: 'nodes', depth: 'depth', joints: 'joints', images: 'images', pixels: 'pixels' },
  stored: { nodes: 'nodes', depth: 'fileDepth', joints: 'storedJoints', images: 'images', pixels: 'filePixels' },
  file: { nodes: 'fileNodes', depth: 'fileDepth', joints: 'joints', images: 'fileImages', pixels: 'filePixels' },
} as const satisfies Record<FileKind, object>;

/** THE ONE check of a file's totals, for what comes in and what goes out alike, so what was written can be opened again. */
export function withinFileTotals({ triangles, vertices, nodes, depth, joints, images, pictures }: Partial<FileTotals>, kind: FileKind): void {
  const held = HELD_TO[kind];
  if (triangles !== undefined) withinModelLimit('triangles', triangles);
  if (vertices !== undefined) withinModelLimit('vertices', vertices);
  if (nodes !== undefined) withinModelLimit(held.nodes, nodes);
  if (depth !== undefined) withinModelLimit(held.depth, depth);
  if (joints !== undefined) withinModelLimit(held.joints, joints);
  if (images !== undefined) withinModelLimit(held.images, images);
  const pixels = MODEL_LIMITS[held.pixels];
  // Told as the longer side each could have if they shared the limit evenly.
  if (pictures && pictures.pixels > pixels) throw new ModelRefused('texture-too-large', { actual: pictures.longest, limit: Math.floor(Math.sqrt(pixels / pictures.count)) });
}

/** How many of its largest models a file that is too much names, for the person to choose what to take out. */
const NAMED = 3;

/** The names of the largest, as a refusal's `subject`. One of no size is not named. */
export const largestNames = (shown: readonly { name: string; size: number }[]): string =>
  shown.filter(({ size }) => size > 0).sort((a, b) => b.size - a.size).slice(0, NAMED).map(({ name }) => name).join(', ');

/** What the importer changed or had to guess, for the person to see before placing the model. */
export const MODEL_WARNINGS = [
  // The format does not say which way is up; its usual one was taken.
  'axis-assumed',
  // The format has no unit, so the real size is unknown.
  'no-units',
  'animation-ignored', 'lights-ignored',
  // Points and lines are not drawn.
  'primitive-skipped',
  // A material uses something beyond the basic one; it is drawn or written without it.
  'material-simplified',
  // Written by a newer version: shown as a plain model, its arrangement was not read.
  'newer-twin',
  // What is round the office was arranged by a newer version, or cannot all be read. The office opens either way.
  'newer-world', 'damaged-world',
] as const;
export type ModelWarning = (typeof MODEL_WARNINGS)[number];
