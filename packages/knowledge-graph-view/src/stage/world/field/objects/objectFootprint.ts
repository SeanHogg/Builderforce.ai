/**
 * How an object's model fills the rectangle a person gave it: the platform is as wide and as deep as the rectangle, and everything
 * else grows evenly with the smaller side, so a model is never stretched. Design units. Pure.
 */

import type { GroundRect } from '../../../../viewSpec/worldEditing';
import { MODEL_HEIGHT, PLATFORM } from './objectModels';

/** A model grows no larger than this, however large its rectangle is. */
const MOST = 1.8;
/** How a model stands on its platform: turned a little to the side (radians). */
export const MODEL_TURN = -0.32;
/** How far the glow under an object reaches past it, at scale 1. */
const GLOW_REACH = { selected: 1.85, plain: 0.85 } as const;

/** The model's scale in this rectangle; 1 for the design's own platform. */
export const objectScale = ({ width, depth }: Pick<GroundRect, 'width' | 'depth'>): number =>
    Math.min(width / PLATFORM.width, depth / PLATFORM.depth, MOST);

/** How high an object stands above the ground, its model included. */
export const objectHeight = (at: Pick<GroundRect, 'width' | 'depth'>): number => (PLATFORM.top + MODEL_HEIGHT) * objectScale(at);

/** The radii of the glow under an object. */
export function glowRadii(at: Pick<GroundRect, 'width' | 'depth'>, selected: boolean): { x: number; z: number } {
    const past = (selected ? GLOW_REACH.selected : GLOW_REACH.plain) * objectScale(at);
    return { x: at.width / 2 + past, z: at.depth / 2 + past };
}
