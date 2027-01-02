/**
 * What the interaction layer can tell the other layers of its stage about a screen point (client px): the object under it, and
 * the ground point. ONE ray and ONE pick rule (`hoverTargetOn`) for every gesture on the stage; the field's gestures
 * (`world/field/FieldEditing`) ask here instead of casting their own.
 */

import type { StageBus } from '../anchor/stageBus';
import type { Target } from './affordances';

export interface StagePick {
    objectAt(clientX: number, clientY: number): Target | null;
    /** World units, on the horizontal plane at `height`. */
    groundAt(clientX: number, clientY: number, height?: number): [number, number] | null;
}

const PICKS = new WeakMap<StageBus, StagePick>();

/** Published while the interaction layer is mounted; returns the withdrawal. */
export function publishStagePick(bus: StageBus, pick: StagePick): () => void {
    PICKS.set(bus, pick);
    return () => { if (PICKS.get(bus) === pick) PICKS.delete(bus); };
}

export function stagePickOf(bus: StageBus): StagePick | null {
    return PICKS.get(bus) ?? null;
}

/** The stage's own mark (a building, a room) at a point of its canvas, px from the corner, which `objectAt` leaves out; null for none. */
export function markAt(bus: Pick<StageBus, 'pick' | 'keys'>, x: number, y: number): Pick<Target, 'source' | 'ref' | 'key'> | null {
    const hit = bus.pick(x, y), key = hit?.kind === 'mark' ? bus.keys[hit.slot] : undefined;
    return key === undefined ? null : { source: 'mark', ref: key, key };
}

const CLAIMS =new WeakMap<StageBus, (t: Target) => boolean>();

/** A gesture waiting for an object (a connection's other end) takes the next pick, so the pick neither selects nor opens it. */
export function claimPicks(bus: StageBus, claim: (t: Target) => boolean): () => void {
    CLAIMS.set(bus, claim);
    return () => { if (CLAIMS.get(bus) === claim) CLAIMS.delete(bus); };
}

/** True when a waiting gesture took this pick. */
export function pickClaimed(bus: StageBus, t: Target): boolean {
    return CLAIMS.get(bus)?.(t) ?? false;
}
