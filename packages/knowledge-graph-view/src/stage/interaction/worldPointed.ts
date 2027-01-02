/**
 * What the pointer or the keyboard is on (a place's row id, a mark's key), for the signs, which name a far place while it is. The
 * interaction layer writes it; the two draw in different React roots, so they meet here, on the stage's bus.
 */

import type { StageBus } from '../anchor/stageBus';

const POINTED = new WeakMap<StageBus, string | null>();

export const worldPointedOf = (bus: StageBus): string | null => POINTED.get(bus) ?? null;

/** The stage draws on demand: a change asks for the frame that shows it. */
export function setWorldPointed(bus: StageBus, key: string | null): void {
    if (worldPointedOf(bus) === key) return;
    POINTED.set(bus, key);
    bus.invalidate();
}
