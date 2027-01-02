/**
 * The ground is held: a session is being placed, moved or resized, so every press over it is that gesture's. The field's own
 * gestures and a click that enters a session or a town ask here and stand down until it is let go.
 */

import type { StageBus } from '../anchor/stageBus';

const HELD = new WeakMap<StageBus, number>();

/** Holds the ground; returns the letting go. */
export function holdGround(bus: StageBus): () => void {
    HELD.set(bus, (HELD.get(bus) ?? 0) + 1);
    return () => { HELD.set(bus, Math.max(0, (HELD.get(bus) ?? 0) - 1)); };
}

export const groundHeld = (bus: StageBus): boolean => (HELD.get(bus) ?? 0) > 0;
