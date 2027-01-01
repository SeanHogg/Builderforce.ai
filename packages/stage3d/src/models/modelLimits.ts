/**
 * WHAT A MODEL FILE MAY BE, and the answer when it is not: a typed reason with the number that broke it, never a sentence. The host
 * words each code in the reader's language. No three: a host can judge a refusal without loading the engine.
 */

import { ASSET_MAX_MODEL_BYTES } from '@builderforce/asset-limits';

export const MODEL_LIMITS = {
  bytes: ASSET_MAX_MODEL_BYTES,
  triangles: 1_000_000,
  nodes: 5_000,
  /** Pixels along a texture's longer side. */
  texture: 4_096,
} as const;
export type ModelLimits = Readonly<Record<keyof typeof MODEL_LIMITS, number>>;

export const MODEL_REFUSALS = [
  'too-large', 'too-many-triangles', 'too-many-nodes', 'texture-too-large',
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
  /** The file's own word for what was refused: an extension's name. */
  subject?: string;
}

/** A model the engine will not open. `code` is for the host to word; `message` is for logs only. */
export class ModelRefused extends Error {
  constructor(readonly code: ModelRefusal, readonly detail: ModelRefusalDetail = {}, options?: ErrorOptions) {
    super(`model refused: ${code}${detail.subject ? ` (${detail.subject})` : ''}${detail.limit === undefined ? '' : ` (${detail.actual} > ${detail.limit})`}`, options);
    this.name = 'ModelRefused';
  }
}

const OVER: Readonly<Record<keyof ModelLimits, ModelRefusal>> = {
  bytes: 'too-large', triangles: 'too-many-triangles', nodes: 'too-many-nodes', texture: 'texture-too-large',
};

/** Refuse the file when it has more of `what` than it may. */
export function withinModelLimit(what: keyof ModelLimits, actual: number): void {
  const limit = MODEL_LIMITS[what];
  if (actual > limit) throw new ModelRefused(OVER[what], { actual, limit });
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
