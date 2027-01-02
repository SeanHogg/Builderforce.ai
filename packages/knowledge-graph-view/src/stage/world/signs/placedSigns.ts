/**
 * Where the signs layer put its plates this frame, for the other labels over the same ground (the sessions'), which keep off them.
 * The two draw in different React roots, so they meet here, on the stage's bus, as the plates' heights do (`plateHeights.ts`).
 */

import type { StageBus } from '../../anchor/stageBus';
import type { PlacedSign } from './keepOnStage';

const PLACED = new WeakMap<StageBus, readonly PlacedSign[]>();
const NONE: readonly PlacedSign[] = [];

export const placedSignsOf = (bus: StageBus): readonly PlacedSign[] => PLACED.get(bus) ?? NONE;

const same = (a: PlacedSign, b: PlacedSign): boolean =>
    Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.h - b.h) < 0.5 && Math.abs(a.half - b.half) < 0.5;

/** Replaces them; true when any came, went or moved: the other labels may have been placed already, and need one more frame. */
export function setPlacedSigns(bus: StageBus, placed: readonly PlacedSign[]): boolean {
    const before = placedSignsOf(bus);
    PLACED.set(bus, placed);
    return before.length !== placed.length || placed.some((sign, i) => !same(sign, before[i]!));
}
