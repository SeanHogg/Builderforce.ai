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
  /** Pictures it lists, the same one again included: as many as it may have parts. */
  images: 5_000,
  /** Pixels along a texture's longer side. */
  texture: 4_096,
  /** Pixels of all its pictures together: 32 of the largest. */
  pixels: 32 * 4_096 * 4_096,
  /** Vertices it asks to be placed: a part's own, again for each use, instance and morph target. */
  vertices: 50_000_000,
  /** Numbers in all its lists together, as read into memory (four bytes each). Only lists that share bytes or carry none get here. */
  numbers: 128 * 1_024 * 1_024,
} as const;
export type ModelLimits = Readonly<Record<keyof typeof MODEL_LIMITS, number>>;

export const MODEL_REFUSALS = [
  'too-large', 'too-many-triangles', 'too-many-nodes', 'too-many-pictures', 'texture-too-large',
  // A file about to be written, not one being read: `subject` names its largest models.
  'too-many-file-parts',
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

/** The refusal for each limit. `triangle`: how many of the unit make a triangle, for a limit the person is told in triangles. */
const OVER: Readonly<Record<Exclude<keyof ModelLimits, 'pixels'>, { code: ModelRefusal; triangle?: number }>> = {
  bytes: { code: 'too-large' }, triangles: { code: 'too-many-triangles' }, nodes: { code: 'too-many-nodes' }, fileNodes: { code: 'too-many-nodes' },
  images: { code: 'too-many-pictures' }, texture: { code: 'texture-too-large' },
  points: { code: 'too-many-triangles', triangle: 3 }, vertices: { code: 'too-many-triangles', triangle: 3 }, numbers: { code: 'too-many-triangles', triangle: 9 },
};

/** Refuse the file when it has more of `what` than it may. */
export function withinModelLimit(what: keyof typeof OVER, actual: number): void {
  const limit = MODEL_LIMITS[what];
  if (actual <= limit) return;
  const { code, triangle } = OVER[what];
  throw new ModelRefused(code, triangle ? { actual: Math.ceil(actual / triangle), limit: MODEL_LIMITS.triangles } : { actual, limit });
}

/** What may still be read, asked before each list or picture is copied. Models read with the same one share `MODEL_LIMITS.numbers`. */
export function readingBudget(): (numbers: number) => void {
  let total = 0;
  return (numbers) => {
    total += numbers;
    withinModelLimit('numbers', total);
  };
}

/** Refuse pictures that are too much together. Told as the longer side each could have if they shared the limit evenly. */
export function withinPictureLimit(pictures: readonly { width: number; height: number }[]): void {
  if (pictures.reduce((sum, { width, height }) => sum + width * height, 0) <= MODEL_LIMITS.pixels) return;
  const actual = pictures.reduce((longest, { width, height }) => Math.max(longest, width, height), 0);
  throw new ModelRefused('texture-too-large', { actual, limit: Math.floor(Math.sqrt(MODEL_LIMITS.pixels / pictures.length)) });
}

/** What the importer changed or had to guess, for the person to see before placing the model. */
export const MODEL_WARNINGS = [
  // The format does not say which way is up; its usual one was taken.
  'axis-assumed',
  // The format has no unit, so the real size is unknown.
  'no-units',
  'animation-ignored', 'skin-ignored', 'lights-ignored',
  // Points and lines are not drawn.
  'primitive-skipped',
  // A material uses something beyond the basic one; it is drawn or written without it.
  'material-simplified',
  // Written by a newer version: shown as a plain model, its arrangement was not read.
  'newer-twin',
] as const;
export type ModelWarning = (typeof MODEL_WARNINGS)[number];
