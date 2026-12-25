/**
 * How tall each place's plate is on this stage (px, by place anchor id), as the signs layer measured it: the handle badge that
 * stands above a plate (`interaction/Handles`) reads it to stand clear, whatever rows the plate has or wraps to. The two draw in
 * different React roots, so they meet here, on the stage's bus, with no layout read of their own.
 */

import type { StageBus } from '../../anchor/stageBus';

const HEIGHTS = new WeakMap<StageBus, ReadonlyMap<string, number>>();
const NONE: ReadonlyMap<string, number> = new Map();

/** The plate's measured height; undefined until it has been measured. */
export const plateHeightOf = (bus: StageBus, placeId: string): number | undefined => HEIGHTS.get(bus)?.get(placeId);

/** Replaces the stage's plate heights; true when any changed (the badges need another frame). */
export function setPlateHeights(bus: StageBus, heights: ReadonlyMap<string, number>): boolean {
    const last = HEIGHTS.get(bus) ?? NONE;
    if (last.size === heights.size && [...heights].every(([id, height]) => last.get(id) === height)) return false;
    HEIGHTS.set(bus, heights);
    return true;
}
