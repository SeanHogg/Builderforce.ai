/**
 * How an object's model fills the rectangle a person gave it: the platform is as wide and as deep as the rectangle, and everything
 * else grows evenly with the smaller side, so a model is never stretched. Design units. Pure.
 */

import type { GroundRect, WorldObjectPlacement } from '../../../../viewSpec/worldEditing';
import type { TargetSize } from '../../PlaceTarget';
import { MODEL_HEIGHTS, PLATFORM } from './modelParts';
import { lookOf } from './objectLooks';

/** A model grows no larger than this, however large its rectangle is. */
const MOST = 1.8;
/** How a model stands on its platform: turned a little to the side (radians). */
export const MODEL_TURN = -0.32;
/** How far the glow under an object reaches past it, at scale 1. */
const GLOW_REACH = { selected: 1.85, plain: 0.85 } as const;

/** The model's scale in this rectangle; 1 for the design's own platform. */
export const objectScale = ({ width, depth }: Pick<GroundRect, 'width' | 'depth'>): number =>
    Math.min(width / PLATFORM.width, depth / PLATFORM.depth, MOST);

/** How high an object stands above the ground, the model of its kind included: what a person points at, and its rim, end where it does. */
export const objectHeight = (at: Pick<WorldObjectPlacement, 'width' | 'depth' | 'kind'>): number => (PLATFORM.top + MODEL_HEIGHTS[lookOf(at.kind).model]) * objectScale(at);

/** What a person points at: the platform over the whole rectangle, and the model standing in its middle. */
export function objectBoxes(at: Pick<WorldObjectPlacement, 'width' | 'depth' | 'kind'>): TargetSize & { readonly middle: TargetSize } {
    const scale = objectScale(at);
    return { w: at.width, h: PLATFORM.top * scale, d: at.depth, middle: { w: PLATFORM.width * scale, h: objectHeight(at), d: PLATFORM.depth * scale } };
}

/** The radii of the glow under an object. */
export function glowRadii(at: Pick<GroundRect, 'width' | 'depth'>, selected: boolean): { x: number; z: number } {
    const past = (selected ? GLOW_REACH.selected : GLOW_REACH.plain) * objectScale(at);
    return { x: at.width / 2 + past, z: at.depth / 2 + past };
}
